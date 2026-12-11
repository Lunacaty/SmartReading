import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import {
  generateQuizzes,
  listQuizzes,
  deleteQuiz,
  judgeObjective,
  judgeSubjective,
  saveAnswer,
  getAnswers
} from '../quizGenerator'
import type { QuizType } from '@shared/types'

export function registerQuizIpc(): void {
  ipcMain.handle(IPC.QUIZ_GENERATE, async (_e, nodeId: number, configId: number | null, count?: number) =>
    generateQuizzes(nodeId, configId, count ?? 1)
  )

  ipcMain.handle(IPC.QUIZ_LIST, (_e, bookId: number, nodeId?: number | null) => listQuizzes(bookId, nodeId))

  ipcMain.handle(IPC.QUIZ_ANSWER, async (_e, payload: { quizId: number; type: QuizType; userAnswer: string; correct: string; configId?: number | null; timeSpentMs?: number | null }) => {
    let result: { score: number; feedback: string }
    if (payload.type === 'single' || payload.type === 'multiple') {
      result = judgeObjective(payload.type, payload.userAnswer, payload.correct)
    } else {
      result = await judgeSubjective(payload.quizId, payload.userAnswer, payload.configId ?? null)
    }
    const saved = saveAnswer(payload.quizId, payload.userAnswer, result.score, result.feedback, payload.timeSpentMs ?? null)
    return { ...saved, ...result }
  })

  ipcMain.handle(IPC.QUIZ_ANSWERS, (_e, quizId: number) => getAnswers(quizId))

  ipcMain.handle('quiz:delete', (_e, id: number) => {
    deleteQuiz(id)
    return true
  })
}
