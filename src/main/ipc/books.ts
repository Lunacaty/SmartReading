import { ipcMain, dialog, BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import {
  listBooks,
  getBook,
  getToc,
  deleteBook,
  updateBook,
  createManualBook,
  importParsedBook,
  getNode,
  updateNode,
  addNode,
  deleteNode,
  moveNode,
  reorderSiblings,
  fixTocLevels
} from '../bookBuilder'
import { exportMarkdown, exportPdf, exportNotesOnlyMarkdown, exportPath } from '../exportService'
import type { TocNodeInput } from '@shared/types'

export function registerBookIpc(): void {
  ipcMain.handle(IPC.BOOK_LIST, () => listBooks())

  ipcMain.handle('dialog:selectFile', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const res = await dialog.showOpenDialog(win!, {
      title: '选择要导入的文件',
      filters: [{ name: '文档', extensions: ['docx', 'txt', 'md'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths.length) return null
    return res.filePaths[0]
  })

  ipcMain.handle(IPC.BOOK_GET, (_e, id: number) => getBook(id))
  ipcMain.handle(IPC.BOOK_GET_TOC, (_e, id: number) => getToc(id))
  ipcMain.handle(IPC.BOOK_GET_NODE, (_e, id: number) => getNode(id))

  ipcMain.handle(IPC.BOOK_CREATE_MANUAL, (_e, title: string, nodes: TocNodeInput[]) => createManualBook(title, nodes))

  ipcMain.handle(IPC.BOOK_IMPORT_FILE, async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const res = await dialog.showOpenDialog(win!, {
      title: '选择要导入的书籍文件',
      filters: [{ name: '文档', extensions: ['docx', 'txt', 'md'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths.length) return null
    return importParsedBook(res.filePaths[0])
  })

  ipcMain.handle(IPC.BOOK_DELETE, (_e, id: number) => {
    deleteBook(id)
    return true
  })

  ipcMain.handle(IPC.BOOK_UPDATE, (_e, id: number, patch: Parameters<typeof updateBook>[1]) => {
    updateBook(id, patch)
    return getBook(id)
  })

  ipcMain.handle(IPC.BOOK_UPDATE_NODE, (_e, nodeId: number, patch: Parameters<typeof updateNode>[1]) => {
    updateNode(nodeId, patch)
    return getNode(nodeId)
  })

  ipcMain.handle(IPC.BOOK_ADD_NODE, (_e, bookId: number, parentId: number | null, title: string, level: number, content: string) =>
    addNode(bookId, parentId, title, level, content)
  )

  ipcMain.handle(IPC.BOOK_DELETE_NODE, (_e, nodeId: number) => {
    deleteNode(nodeId)
    return true
  })

  ipcMain.handle(IPC.BOOK_MOVE_NODE, (_e, nodeId: number, parentId: number | null, newOrd: number, bookId: number) => {
    moveNode(nodeId, parentId, newOrd)
    reorderSiblings(bookId, parentId)
    return getToc(bookId)
  })

  ipcMain.handle(IPC.BOOK_EXPORT_MARKDOWN, async (e, bookId: number, maxLevel?: number, type?: string) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const book = getBook(bookId)
    const res = await dialog.showSaveDialog(win!, {
      title: '导出 Markdown',
      defaultPath: joinName(book?.title ?? 'note', '.md'),
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    })
    if (res.canceled || !res.filePath) return null
    if (type === 'notes') await exportNotesOnlyMarkdown(bookId, res.filePath, maxLevel || undefined)
    else await exportMarkdown(bookId, res.filePath, maxLevel || undefined)
    return res.filePath
  })

  ipcMain.handle(IPC.BOOK_EXPORT_PDF, async (e, bookId: number, maxLevel?: number, type?: string) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const book = getBook(bookId)
    const res = await dialog.showSaveDialog(win!, {
      title: '导出 PDF',
      defaultPath: joinName(book?.title ?? 'note', '.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (res.canceled || !res.filePath) return null
    await exportPdf(bookId, res.filePath, maxLevel || undefined, (type === 'notes' ? 'notes' : 'both'))
    return res.filePath
  })

  ipcMain.handle(IPC.BOOK_EXPORT_NOTES, async (e, bookId: number, maxLevel?: number) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const book = getBook(bookId)
    const res = await dialog.showSaveDialog(win!, {
      title: '仅导出笔记',
      defaultPath: joinName(book?.title ?? 'note', '_notes.md'),
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    })
    if (res.canceled || !res.filePath) return null
    await exportNotesOnlyMarkdown(bookId, res.filePath, maxLevel || undefined)
    return res.filePath
  })

  ipcMain.handle('book:fixLevels', (_e, bookId: number) => {
    fixTocLevels(bookId)
    return getToc(bookId)
  })
}

function joinName(name: string, ext: string): string {
  return `${name.replace(/[\\/:*?"<>|]/g, '_')}${ext}`
}
