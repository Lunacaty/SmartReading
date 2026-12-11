import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import { getSetting, setSetting, getAllSettings } from '../settingsStore'
import { buildEmbeddings, embeddingsStatus, ragSearch } from '../embeddings'

export function registerSettingsIpc(): void {
  ipcMain.handle(IPC.SETTINGS_GET, (_e, key: string) => getSetting(key))
  ipcMain.handle(IPC.SETTINGS_SET, (_e, key: string, value: string) => {
    setSetting(key, value)
    return true
  })
  ipcMain.handle(IPC.SETTINGS_GET_ALL, () => getAllSettings())

  ipcMain.handle(IPC.EMBEDDINGS_BUILD, async (_e, bookId: number, configId: number | null) => {
    return buildEmbeddings(bookId, configId)
  })
  ipcMain.handle(IPC.EMBEDDINGS_STATUS, (_e, bookId: number) => embeddingsStatus(bookId))
  ipcMain.handle(IPC.RAG_SEARCH, async (_e, bookId: number, query: string, topK?: number, configId?: number | null, excludeNodeId?: number) => {
    return ragSearch(bookId, query, topK ?? 3, configId ?? null, excludeNodeId)
  })
}
