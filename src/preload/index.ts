import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import { IPC, EVENTS } from '@shared/ipc'
import type {
  Book,
  TocNode,
  TocNodeInput,
  ChatMessage,
  ChatAttachment,
  Quiz,
  UserAnswer,
  AIConfig,
  AIConfigInput,
  NoteVersion,
  NoteGenProgress,
  RagResult,
  OptimProgress
} from '@shared/types'

const api = {
  book: {
    list: (): Promise<Book[]> => ipcRenderer.invoke(IPC.BOOK_LIST),
    get: (id: number): Promise<Book | null> => ipcRenderer.invoke(IPC.BOOK_GET, id),
    getToc: (id: number): Promise<TocNode[]> => ipcRenderer.invoke(IPC.BOOK_GET_TOC, id),
    getNode: (id: number): Promise<TocNode | null> => ipcRenderer.invoke(IPC.BOOK_GET_NODE, id),
    createManual: (title: string, nodes: TocNodeInput[]): Promise<Book> => ipcRenderer.invoke(IPC.BOOK_CREATE_MANUAL, title, nodes),
    importFile: (): Promise<Book | null> => ipcRenderer.invoke(IPC.BOOK_IMPORT_FILE),
    delete: (id: number): Promise<boolean> => ipcRenderer.invoke(IPC.BOOK_DELETE, id),
    update: (id: number, patch: Partial<Pick<Book, 'title' | 'cover_path' | 'last_opened_node_id' | 'ai_config_id'>>): Promise<Book | null> =>
      ipcRenderer.invoke(IPC.BOOK_UPDATE, id, patch),
    updateNode: (nodeId: number, patch: Partial<Pick<TocNode, 'title' | 'content_text' | 'note_markdown'>>): Promise<TocNode | null> =>
      ipcRenderer.invoke(IPC.BOOK_UPDATE_NODE, nodeId, patch),
    addNode: (bookId: number, parentId: number | null, title: string, level: number, content: string): Promise<TocNode> =>
      ipcRenderer.invoke(IPC.BOOK_ADD_NODE, bookId, parentId, title, level, content),
    deleteNode: (nodeId: number): Promise<boolean> => ipcRenderer.invoke(IPC.BOOK_DELETE_NODE, nodeId),
    moveNode: (nodeId: number, parentId: number | null, newOrd: number, bookId: number): Promise<TocNode[]> =>
      ipcRenderer.invoke(IPC.BOOK_MOVE_NODE, nodeId, parentId, newOrd, bookId),
    exportMarkdown: (bookId: number, maxLevel?: number, type?: string): Promise<string | null> => ipcRenderer.invoke(IPC.BOOK_EXPORT_MARKDOWN, bookId, maxLevel ?? 0, type),
    exportPdf: (bookId: number, maxLevel?: number, type?: string): Promise<string | null> => ipcRenderer.invoke(IPC.BOOK_EXPORT_PDF, bookId, maxLevel ?? 0, type),
    exportNotes: (bookId: number, maxLevel?: number): Promise<string | null> => ipcRenderer.invoke(IPC.BOOK_EXPORT_NOTES, bookId, maxLevel ?? 0),
    selectFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:selectFile'),
    fixLevels: (bookId: number): Promise<TocNode[]> => ipcRenderer.invoke('book:fixLevels', bookId)
  },

  note: {
    generateOne: (nodeId: number, configId?: number | null): Promise<string> => ipcRenderer.invoke(IPC.NOTE_GENERATE_ONE, nodeId, configId ?? null),
    generateStream: (nodeId: number, configId: number | null): Promise<{ ok: boolean; markdown: string | null; cancelled?: boolean; error?: string }> =>
      ipcRenderer.invoke(IPC.NOTE_GENERATE_STREAM, nodeId, configId),
    generateBatch: (nodeIds: number[], configId: number | null, concurrency?: number, contentOverrides?: Record<number, string> | null): Promise<{ batchId: string; ok: boolean; error?: string }> =>
      ipcRenderer.invoke(IPC.NOTE_GENERATE_BATCH, nodeIds, configId, concurrency ?? 2, contentOverrides ?? null),
    cancelBatch: (batchId: string): Promise<boolean> => ipcRenderer.invoke(IPC.NOTE_CANCEL_BATCH, batchId),
    save: (nodeId: number, markdown: string): Promise<boolean> => ipcRenderer.invoke(IPC.NOTE_SAVE, nodeId, markdown),
    getVersions: (nodeId: number): Promise<NoteVersion[]> => ipcRenderer.invoke(IPC.NOTE_GET_VERSIONS, nodeId),
    restoreVersion: (versionId: number): Promise<boolean> => ipcRenderer.invoke(IPC.NOTE_RESTORE_VERSION, versionId),
    onProgress: (cb: (p: NoteGenProgress & { batchId: string }) => void): (() => void) =>
      onEvent(EVENTS.NOTE_PROGRESS, cb),
    onDelta: (cb: (data: { nodeId: number; delta: string }) => void): (() => void) =>
      onEvent(EVENTS.NOTE_DELTA, cb)
  },

  chat: {
    send: (payload: { bookId: number; nodeId: number | null; question: string; useRag: boolean; configId: number | null }): Promise<{ chatId: string; ok: boolean; error?: string }> =>
      ipcRenderer.invoke(IPC.CHAT_SEND, payload),
    cancel: (chatId: string): Promise<boolean> => ipcRenderer.invoke(IPC.CHAT_CANCEL, chatId),
    history: (bookId: number, nodeId: number | null): Promise<ChatMessage[]> => ipcRenderer.invoke(IPC.CHAT_HISTORY, bookId, nodeId),
    clear: (bookId: number, nodeId: number | null): Promise<boolean> => ipcRenderer.invoke(IPC.CHAT_CLEAR, bookId, nodeId),
    multimodal: (payload: { configId: number | null; bookId: number; nodeId: number | null; text: string; images: ChatAttachment[] }): Promise<{ content: string; model: string }> =>
      ipcRenderer.invoke(IPC.CHAT_MULTIMODAL, payload),
    onDelta: (cb: (data: { chatId: string; delta: string }) => void): (() => void) => onEvent(EVENTS.CHAT_DELTA, cb),
    onDone: (cb: (data: { chatId: string }) => void): (() => void) => onEvent(EVENTS.CHAT_DONE, cb),
    onError: (cb: (data: { chatId: string; error: string }) => void): (() => void) => onEvent(EVENTS.CHAT_ERROR, cb)
  },

  quiz: {
    generate: (nodeId: number, configId: number | null, count?: number): Promise<Quiz[]> => ipcRenderer.invoke(IPC.QUIZ_GENERATE, nodeId, configId, count),
    list: (bookId: number, nodeId?: number | null): Promise<Quiz[]> => ipcRenderer.invoke(IPC.QUIZ_LIST, bookId, nodeId),
    answer: (payload: { quizId: number; type: Quiz['type']; userAnswer: string; correct: string; configId?: number | null; timeSpentMs?: number | null }): Promise<UserAnswer & { score: number; feedback: string }> =>
      ipcRenderer.invoke(IPC.QUIZ_ANSWER, payload),
    answers: (quizId: number): Promise<UserAnswer[]> => ipcRenderer.invoke(IPC.QUIZ_ANSWERS, quizId)
  },

  aiConfig: {
    list: (): Promise<AIConfig[]> => ipcRenderer.invoke(IPC.AI_CONFIG_LIST),
    save: (input: AIConfigInput, id?: number): Promise<AIConfig> => ipcRenderer.invoke(IPC.AI_CONFIG_SAVE, input, id),
    delete: (id: number): Promise<boolean> => ipcRenderer.invoke(IPC.AI_CONFIG_DELETE, id),
    setDefault: (id: number): Promise<AIConfig> => ipcRenderer.invoke(IPC.AI_CONFIG_SET_DEFAULT, id),
    test: (id: number): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke(IPC.AI_CONFIG_TEST, id)
  },

  settings: {
    get: (key: string): Promise<string | null> => ipcRenderer.invoke(IPC.SETTINGS_GET, key),
    set: (key: string, value: string): Promise<boolean> => ipcRenderer.invoke(IPC.SETTINGS_SET, key, value),
    getAll: (): Promise<Record<string, string>> => ipcRenderer.invoke(IPC.SETTINGS_GET_ALL)
  },

  rag: {
    buildEmbeddings: (bookId: number, configId: number | null): Promise<{ total: number; done: number }> =>
      ipcRenderer.invoke(IPC.EMBEDDINGS_BUILD, bookId, configId),
    status: (bookId: number): Promise<{ total: number; done: number; failed: number }> => ipcRenderer.invoke(IPC.EMBEDDINGS_STATUS, bookId),
    search: (bookId: number, query: string, topK?: number, configId?: number | null, excludeNodeId?: number): Promise<RagResult[]> =>
      ipcRenderer.invoke(IPC.RAG_SEARCH, bookId, query, topK, configId, excludeNodeId)
  },

  optimization: {
    discover: (filePath: string, configId: number | null): Promise<{ ok: boolean; toc: any[] | null; error?: string }> =>
      ipcRenderer.invoke(IPC.OPT_DISCOVER, filePath, configId),
    optimize: (filePath: string, toc: any[], configId: number | null, concurrency: number): Promise<{ ok: boolean; nodes: any[] | null; error?: string }> =>
      ipcRenderer.invoke(IPC.OPT_OPTIMIZE, filePath, toc, configId, concurrency),
    refineToc: (toc: any[], configId: number | null): Promise<{ ok: boolean; toc: any[] | null; error?: string }> =>
      ipcRenderer.invoke(IPC.OPT_REFINE_TOC, toc, configId),
    generateToc: (rawText: string, configId: number | null): Promise<{ ok: boolean; toc: any[] | null; error?: string }> =>
      ipcRenderer.invoke(IPC.OPT_GENERATE_TOC, rawText, configId),
    onProgress: (cb: (p: OptimProgress) => void): (() => void) =>
      onEvent(EVENTS.OPT_PROGRESS, cb)
  }
}

function onEvent<T>(channel: string, cb: (data: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, data: T) => cb(data)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('api', api)

export type DeepReadApi = typeof api
