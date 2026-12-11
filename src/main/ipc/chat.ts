import { ipcMain, BrowserWindow } from 'electron'
import { randomUUID } from 'crypto'
import { IPC, EVENTS } from '@shared/ipc'
import { sendChatStream, cancelChat, chatHistory, clearChat } from '../chatService'
import { solveMultimodal, saveMultimodalRecord } from '../multimodal'
import type { ChatAttachment } from '@shared/types'

export function registerChatIpc(): void {
  ipcMain.handle(IPC.CHAT_SEND, async (e, payload: { bookId: number; nodeId: number | null; question: string; useRag: boolean; configId: number | null }) => {
    const chatId = randomUUID()
    const win = BrowserWindow.fromWebContents(e.sender)
    const sender = win?.webContents
    try {
      await sendChatStream(
        chatId,
        payload.bookId,
        payload.nodeId,
        payload.question,
        payload.useRag,
        payload.configId,
        (delta) => sender?.send(EVENTS.CHAT_DELTA, { chatId, delta }),
        undefined
      )
      sender?.send(EVENTS.CHAT_DONE, { chatId })
      return { chatId, ok: true }
    } catch (err) {
      sender?.send(EVENTS.CHAT_ERROR, { chatId, error: (err as Error).message })
      return { chatId, ok: false, error: (err as Error).message }
    }
  })

  ipcMain.handle(IPC.CHAT_CANCEL, (_e, chatId: string) => {
    cancelChat(chatId)
    return true
  })

  ipcMain.handle(IPC.CHAT_HISTORY, (_e, bookId: number, nodeId: number | null) => chatHistory(bookId, nodeId))

  ipcMain.handle(IPC.CHAT_CLEAR, (_e, bookId: number, nodeId: number | null) => {
    clearChat(bookId, nodeId)
    return true
  })

  ipcMain.handle(IPC.CHAT_MULTIMODAL, async (_e, payload: { configId: number | null; bookId: number; nodeId: number | null; text: string; images: ChatAttachment[] }) => {
    const { content, model } = await solveMultimodal(payload.configId, payload.bookId, payload.nodeId, payload.text, payload.images)
    saveMultimodalRecord(payload.bookId, payload.nodeId, payload.text || '图片试题', content, model, payload.images)
    return { content, model }
  })
}
