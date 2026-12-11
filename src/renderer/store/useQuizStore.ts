import { create } from 'zustand'
import type { Quiz, UserAnswer, QuizType } from '@shared/types'

interface QuizState {
  quizzes: Quiz[]
  loading: boolean
  generating: boolean
  answers: Record<number, UserAnswer[]>
  lastResult: Record<number, { score: number; feedback: string }>

  load: (bookId: number, nodeId?: number | null) => Promise<void>
  generate: (nodeId: number, configId: number | null, count?: number) => Promise<void>
  answer: (quiz: Quiz, userAnswer: string, configId: number | null, timeSpentMs?: number | null) => Promise<void>
  loadAnswers: (quizId: number) => Promise<void>
}

export const useQuizStore = create<QuizState>((set, get) => ({
  quizzes: [],
  loading: false,
  generating: false,
  answers: {},
  lastResult: {},

  load: async (bookId, nodeId) => {
    set({ loading: true })
    const quizzes = await window.api.quiz.list(bookId, nodeId ?? null)
    set({ quizzes, loading: false })
  },

  generate: async (nodeId, configId, count) => {
    set({ generating: true })
    try {
      const created = await window.api.quiz.generate(nodeId, configId, count)
      set((s) => ({ quizzes: [...created, ...s.quizzes] }))
    } finally {
      set({ generating: false })
    }
  },

  answer: async (quiz, userAnswer, configId, timeSpentMs) => {
    const res = await window.api.quiz.answer({
      quizId: quiz.id,
      type: quiz.type as QuizType,
      userAnswer,
      correct: quiz.answer,
      configId,
      timeSpentMs: timeSpentMs ?? null
    })
    set((s) => ({
      lastResult: { ...s.lastResult, [quiz.id]: { score: res.score, feedback: res.feedback } },
      answers: { ...s.answers, [quiz.id]: [res as UserAnswer, ...(s.answers[quiz.id] ?? [])] }
    }))
    await get().loadAnswers(quiz.id)
  },

  loadAnswers: async (quizId) => {
    const list = await window.api.quiz.answers(quizId)
    set((s) => ({ answers: { ...s.answers, [quizId]: list } }))
  }
}))
