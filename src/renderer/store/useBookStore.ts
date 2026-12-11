import { create } from 'zustand'
import type { Book, TocNode, TocNodeInput } from '@shared/types'

interface BookState {
  books: Book[]
  currentBook: Book | null
  toc: TocNode[]
  selectedNodeId: number | null
  loading: boolean

  loadBooks: () => Promise<void>
  openBook: (id: number) => Promise<void>
  selectNode: (nodeId: number | null) => void
  refreshToc: () => Promise<void>
  importFile: () => Promise<Book | null>
  createManual: (title: string, nodes: TocNodeInput[]) => Promise<Book>
  deleteBook: (id: number) => Promise<void>
  updateNode: (nodeId: number, patch: Partial<Pick<TocNode, 'title' | 'content_text' | 'note_markdown'>>) => Promise<void>
  addNode: (parentId: number | null, title: string, level: number, content: string) => Promise<void>
  deleteNode: (nodeId: number) => Promise<void>
  moveNode: (nodeId: number, parentId: number | null, newOrd: number) => Promise<void>
  exportMarkdown: (maxLevel?: number, type?: string) => Promise<string | null>
  exportPdf: (maxLevel?: number, type?: string) => Promise<string | null>
  exportNotes: (maxLevel?: number) => Promise<string | null>
  updateBook: (id: number, patch: Partial<Pick<Book, 'title' | 'cover_path' | 'last_opened_node_id' | 'ai_config_id'>>) => Promise<void>
  closeBook: () => void
}

export const useBookStore = create<BookState>((set, get) => ({
  books: [],
  currentBook: null,
  toc: [],
  selectedNodeId: null,
  loading: false,

  loadBooks: async () => {
    set({ loading: true })
    const books = await window.api.book.list()
    set({ books, loading: false })
  },

  openBook: async (id) => {
    set({ loading: true })
    const [book, toc] = await Promise.all([window.api.book.get(id), window.api.book.getToc(id)])
    const first = toc[0]?.id ?? null
    set({ currentBook: book, toc, selectedNodeId: first, loading: false })
    if (book) window.api.book.update(id, { last_opened_node_id: first })
  },

  selectNode: (nodeId) => set({ selectedNodeId: nodeId }),

  refreshToc: async () => {
    const book = get().currentBook
    if (!book) return
    const toc = await window.api.book.getToc(book.id)
    set({ toc })
  },

  importFile: async () => {
    const book = await window.api.book.importFile()
    if (book) await get().loadBooks()
    return book
  },

  createManual: async (title, nodes) => {
    const book = await window.api.book.createManual(title, nodes)
    await get().loadBooks()
    return book
  },

  deleteBook: async (id) => {
    await window.api.book.delete(id)
    await get().loadBooks()
  },

  updateNode: async (nodeId, patch) => {
    await window.api.book.updateNode(nodeId, patch)
    await get().refreshToc()
  },

  addNode: async (parentId, title, level, content) => {
    const book = get().currentBook
    if (!book) return
    await window.api.book.addNode(book.id, parentId, title, level, content)
    await get().refreshToc()
  },

  deleteNode: async (nodeId) => {
    await window.api.book.deleteNode(nodeId)
    await get().refreshToc()
  },

  moveNode: async (nodeId, parentId, newOrd) => {
    const book = get().currentBook
    if (!book) return
    const toc = await window.api.book.moveNode(nodeId, parentId, newOrd, book.id)
    set({ toc })
  },

  exportMarkdown: async (maxLevel, type) => {
    const book = get().currentBook
    if (!book) return null
    return window.api.book.exportMarkdown(book.id, maxLevel, type)
  },

  exportPdf: async (maxLevel, type) => {
    const book = get().currentBook
    if (!book) return null
    return window.api.book.exportPdf(book.id, maxLevel, type)
  },

  exportNotes: async (maxLevel) => {
    const book = get().currentBook
    if (!book) return null
    return window.api.book.exportNotes(book.id, maxLevel)
  },

  updateBook: async (id, patch) => {
    await window.api.book.update(id, patch)
    await get().loadBooks()
    const cur = get().currentBook
    if (cur?.id === id) {
      const fresh = await window.api.book.get(id)
      set({ currentBook: fresh })
    }
  },

  closeBook: () => set({ currentBook: null, toc: [], selectedNodeId: null })
}))
