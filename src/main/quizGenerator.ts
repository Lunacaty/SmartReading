import { getDb } from './db'
import { getNode } from './bookBuilder'
import { chat } from './ai/client'
import { quizPrompt } from './ai/prompts'
import type { Quiz, QuizType, UserAnswer } from '@shared/types'

interface RawQuiz {
  type: string
  question: string
  options: string[] | null
  answer: string
  explanation: string
  difficulty?: string
}

function stripJsonFence(s: string): string {
  let t = s.trim()
  const start = t.indexOf('[')
  const end = t.lastIndexOf(']')
  if (start >= 0 && end > start) t = t.slice(start, end + 1)
  return t
}

function normalizeType(t: string): QuizType {
  const low = t.toLowerCase().trim()
  if (low.includes('single') || low.includes('单选')) return 'single'
  if (low.includes('multiple') || low.includes('多选')) return 'multiple'
  if (low.includes('fill') || low.includes('填空')) return 'fill'
  if (low.includes('short') || low.includes('简答')) return 'short'
  return 'short'
}

export async function generateQuizzes(nodeId: number, configId: number | null, count = 1): Promise<Quiz[]> {
  const node = getNode(nodeId)
  if (!node) throw new Error('节点不存在')
  const note = node.note_markdown || '（暂无笔记，请先生成笔记）'
  const { system, user } = quizPrompt(note, count)
  const { content, model } = await chat({ configId, system, messages: [{ role: 'user', content: user }] })
  const json = stripJsonFence(content)
  let parsed: RawQuiz[]
  try {
    parsed = JSON.parse(json)
  } catch {
    const match = json.match(/\[[\s\S]*\]/)
    if (!match) throw new Error('AI 返回的试题格式无法解析')
    parsed = JSON.parse(match[0])
  }
  const db = getDb()
  const insert = db.prepare(
    `INSERT INTO quizzes (book_id, node_id, type, question, options, answer, explanation, difficulty, tags, model, params, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
  const out: Quiz[] = []
  const tx = db.transaction((items: RawQuiz[]) => {
    for (const q of items) {
      const type = normalizeType(q.type)
      const info = insert.run(
        node.book_id,
        nodeId,
        type,
        q.question,
        q.options ? JSON.stringify(q.options) : null,
        q.answer,
        q.explanation || '',
        q.difficulty || null,
        null,
        model,
        JSON.stringify({ count }),
        Date.now()
      )
      out.push(getQuiz(info.lastInsertRowid as number)!)
    }
  })
  tx(parsed)
  return out
}

export function getQuiz(id: number): Quiz | null {
  return getDb().prepare('SELECT * FROM quizzes WHERE id = ?').get(id) as Quiz | null
}

export function listQuizzes(bookId: number, nodeId?: number | null): Quiz[] {
  if (nodeId != null) {
    return getDb().prepare('SELECT * FROM quizzes WHERE book_id = ? AND node_id = ? ORDER BY created_at DESC').all(bookId, nodeId) as Quiz[]
  }
  return getDb().prepare('SELECT * FROM quizzes WHERE book_id = ? ORDER BY created_at DESC').all(bookId) as Quiz[]
}

export function deleteQuiz(id: number): void {
  getDb().prepare('DELETE FROM quizzes WHERE id = ?').run(id)
}

function normalizeAnswer(s: string): string {
  return s.trim().toLowerCase().replace(/[，,。.\s]/g, '').replace(/^选项[:：]/, '')
}

export function judgeObjective(type: QuizType, userAnswer: string, correct: string): { score: number; feedback: string } {
  const u = normalizeAnswer(userAnswer)
  const c = normalizeAnswer(correct)
  const correctFlag = u === c || (type === 'multiple' && u.split('').sort().join('') === c.split('').sort().join(''))
  return {
    score: correctFlag ? 1 : 0,
    feedback: correctFlag ? '回答正确' : `回答不正确。正确答案：${correct}`
  }
}

export async function judgeSubjective(quizId: number, userAnswer: string, configId: number | null): Promise<{ score: number; feedback: string }> {
  const quiz = getQuiz(quizId)
  if (!quiz) throw new Error('题目不存在')
  const { content } = await chat({
    configId,
    system: '你是一位阅卷老师。请根据题目、参考答案与用户作答，给出 0~100 的得分（整数）与简短评语。输出格式：分数|评语',
    messages: [
      {
        role: 'user',
        content: `题目：${quiz.question}\n参考答案：${quiz.answer}\n用户作答：${userAnswer}`
      }
    ],
    temperature: 0
  })
  const m = content.match(/(\d{1,3})\s*[|｜]\s*([\s\S]*)/)
  if (m) {
    const score = Math.min(100, Math.max(0, parseInt(m[1], 10))) / 100
    return { score, feedback: m[2].trim() }
  }
  return { score: 0, feedback: content.trim() }
}

export function saveAnswer(quizId: number, userAnswer: string, score: number, feedback: string, timeSpentMs: number | null): UserAnswer {
  const info = getDb()
    .prepare('INSERT INTO user_answers (quiz_id, user_answer, score, feedback, timestamp, time_spent_ms) VALUES (?, ?, ?, ?, ?, ?)')
    .run(quizId, userAnswer, score, feedback, Date.now(), timeSpentMs)
  return getDb().prepare('SELECT * FROM user_answers WHERE id = ?').get(info.lastInsertRowid) as UserAnswer
}

export function getAnswers(quizId: number): UserAnswer[] {
  return getDb().prepare('SELECT * FROM user_answers WHERE quiz_id = ? ORDER BY timestamp DESC').all(quizId) as UserAnswer[]
}
