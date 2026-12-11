import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import { listAiConfigs, saveAiConfig, deleteAiConfig, setDefaultAiConfig, getAiConfig } from '../settingsStore'
import { testConfig } from '../ai/client'
import type { AIConfigInput } from '@shared/types'

export function registerAiConfigIpc(): void {
  ipcMain.handle(IPC.AI_CONFIG_LIST, () => listAiConfigs())
  ipcMain.handle(IPC.AI_CONFIG_SAVE, (_e, input: AIConfigInput, id?: number) => saveAiConfig(input, id))
  ipcMain.handle(IPC.AI_CONFIG_DELETE, (_e, id: number) => {
    deleteAiConfig(id)
    return true
  })
  ipcMain.handle(IPC.AI_CONFIG_SET_DEFAULT, (_e, id: number) => {
    setDefaultAiConfig(id)
    return getAiConfig(id)
  })
  ipcMain.handle(IPC.AI_CONFIG_TEST, (_e, id: number) => testConfig(id))
}
