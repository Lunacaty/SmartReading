import { create } from 'zustand'
import type { ChatMessage, ChatAttachment } from '@shared/types'

interface ChatState {
  messages: ChatMessage[]
  streaming: boolean
  streamChatId: string | null
  streamText: string
  error: string | null
  useRag: boolean

  loadHistory: (bookId: number, nodeId: number | null) => Promise<void>
  send: (bookId: number, nodeId: number | null, question: string, configId: number | null) => Promise<void>
  cancel: () => Promise<void>
  clear: (bookId: number, nodeId: number | null) => Promise<void>
  multimodal: (configId: number | null, bookId: number, nodeId: number | null, text: string, images: ChatAttachment[]) => Promise<string>
  setUseRag: (v: boolean) => void
  reset: () => void
}

let unsubDelta: (() => void) | null = null
let unsubDone: (() => void) | null = null
let unsubError: (() => void) | null = null

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  streaming: false,
  streamChatId: null,
  streamText: '',
  error: null,
  useRag: false,

  loadHistory: async (bookId, nodeId) => {
    const messages = await window.api.chat.history(bookId, nodeId)
    set({ messages })
  },

  send: async (bookId, nodeId, question, configId) => {
    set({ streaming: true, streamText: '', error: null })
    const userMsg: ChatMessage = {
      id: -Date.now(),
      book_id: bookId,
      node_id: nodeId,
      role: 'user',
      content: question,
      model: null,
      tokens_in: null,
      tokens_out: null,
      context_node_ids: null,
      attachments: null,
      timestamp: Date.now()
    }
    set((s) => ({ messages: [...s.messages, userMsg] }))

    if (!unsubDelta) unsubDelta = window.api.chat.onDelta((d) => {
      if (d.chatId !== get().streamChatId && get().streamChatId !== null) return
      set((s) => ({ streamChatId: d.chatId, streamText: s.streamText + d.delta }))
    })
    if (!unsubDone) unsubDone = window.api.chat.onDone((d) => {
      set({ streaming: false, streamChatId: null })
      const cur = get()
      const assistantMsg: ChatMessage = {
        id: -Date.now() - 1,
        book_id: bookId,
        node_id: nodeId,
        role: 'assistant',
        content: cur.streamText,
        model: null,
        tokens_in: null,
        tokens_out: null,
        context_node_ids: null,
        attachments: null,
        timestamp: Date.now()
      }
      set((s) => ({ messages: [...s.messages, assistantMsg], streamText: '' }))
    })
    if (!unsubError) unsubError = window.api.chat.onError((d) => {
      set({ streaming: false, error: d.error, streamChatId: null })
    })

    const res = await window.api.chat.send({ bookId, nodeId, question, useRag: get().useRag, configId })
    if (!res.ok) set({ streaming: false, error: res.error ?? '发送失败' })
    else set({ streamChatId: res.chatId })
  },

  cancel: async () => {
    const id = get().streamChatId
    if (id) await window.api.chat.cancel(id)
    set({ streaming: false })
  },

  clear: async (bookId, nodeId) => {
    await window.api.chat.clear(bookId, nodeId)
    set({ messages: [] })
  },

  multimodal: async (configId, bookId, nodeId, text, images) => {
    set({ streaming: true, error: null })
    try {
      const { content } = await window.api.chat.multimodal({ configId, bookId, nodeId, text, images })
      const userMsg: ChatMessage = {
        id: -Date.now(),
        book_id: bookId,
        node_id: nodeId,
        role: 'user',
        content: text || '图片试题',
        model: null,
        tokens_in: null,
        tokens_out: null,
        context_node_ids: null,
        attachments: images,
        timestamp: Date.now()
      }
      const aiMsg: ChatMessage = {
        id: -Date.now() - 1,
        book_id: bookId,
        node_id: nodeId,
        role: 'assistant',
        content,
        model: null,
        tokens_in: null,
        tokens_out: null,
        context_node_ids: null,
        attachments: null,
        timestamp: Date.now()
      }
      set((s) => ({ messages: [...s.messages, userMsg, aiMsg] }))
      return content
    } finally {
      set({ streaming: false })
    }
  },

  setUseRag: (v) => set({ useRag: v }),

  reset: () => set({ messages: [], streaming: false, streamText: '', error: null, streamChatId: null })
}))
