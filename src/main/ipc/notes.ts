import { ipcMain, BrowserWindow } from 'electron'
import { IPC, EVENTS } from '@shared/ipc'
import { generateNote, generateNoteStream, generateBatch, cancelBatch, saveNote, getNoteVersions, restoreNoteVersion } from '../noteGenerator'
import { randomUUID } from 'crypto'

export function registerNoteIpc(): void {
  ipcMain.handle(IPC.NOTE_GENERATE_ONE, async (_e, nodeId: number, configId?: number | null) => {
    return generateNote(nodeId, configId ?? null)
  })

  ipcMain.handle(IPC.NOTE_GENERATE_STREAM, async (e, nodeId: number, configId: number | null) => {
    const controller = new AbortController()
    const win = BrowserWindow.fromWebContents(e.sender)
    const sender = win?.webContents
    try {
      const result = await generateNoteStream(
        nodeId,
        configId,
        (delta) => { sender?.send(EVENTS.NOTE_DELTA, { nodeId, delta }) },
        controller.signal
      )
      return { ok: true, markdown: result }
    } catch (err) {
      const msg = (err as Error).message
      if (msg === 'aborted') return { ok: false, markdown: null, cancelled: true }
      return { ok: false, markdown: null, error: msg }
    }
  })

  ipcMain.handle(IPC.NOTE_GENERATE_BATCH, async (e, nodeIds: number[], configId: number | null, concurrency: number, contentOverrides: Record<number, string> | null) => {
    const batchId = randomUUID()
    const win = BrowserWindow.fromWebContents(e.sender)
    const sender = win?.webContents
    try {
      await generateBatch(batchId, nodeIds, configId, concurrency, contentOverrides ?? null, (p) => {
        sender?.send(EVENTS.NOTE_PROGRESS, { batchId, ...p })
      })
      return { batchId, ok: true }
    } catch (err) {
      return { batchId, ok: false, error: (err as Error).message }
    }
  })

  ipcMain.handle(IPC.NOTE_CANCEL_BATCH, (_e, batchId: string) => {
    cancelBatch(batchId)
    return true
  })

  ipcMain.handle(IPC.NOTE_SAVE, (_e, nodeId: number, markdown: string) => {
    saveNote(nodeId, markdown)
    return true
  })

  ipcMain.handle(IPC.NOTE_GET_VERSIONS, (_e, nodeId: number) => getNoteVersions(nodeId))

  ipcMain.handle(IPC.NOTE_RESTORE_VERSION, (_e, versionId: number) => {
    restoreNoteVersion(versionId)
    return true
  })
}
