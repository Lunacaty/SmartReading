import { ipcMain, BrowserWindow } from 'electron'
import { IPC, EVENTS } from '@shared/ipc'
import { discoverStructure, optimizeContent, refineStructure, generateTocFromText } from '../optimizationService'
import type { TocNodeInput } from '@shared/types'

export function registerOptimizationIpc(): void {
  ipcMain.handle(IPC.OPT_DISCOVER, async (e, filePath: string, configId: number | null) => {
    console.log('[OptIPC] discover called with:', filePath, 'configId:', configId)
    const win = BrowserWindow.fromWebContents(e.sender)
    const sender = win?.webContents
    try {
      const toc = await discoverStructure(filePath, configId, (p) => {
        sender?.send(EVENTS.OPT_PROGRESS, p)
      })
      console.log('[OptIPC] discover done, toc length:', toc?.length)
      return { ok: true, toc }
    } catch (err: any) {
      console.error('[OptIPC] discover error:', err)
      return { ok: false, toc: null, error: err?.message || '未知错误' }
    }
  })

  ipcMain.handle(IPC.OPT_OPTIMIZE, async (e, filePath: string, toc: TocNodeInput[], configId: number | null, concurrency: number) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const sender = win?.webContents
    try {
      const nodes = await optimizeContent(filePath, toc as any, configId, concurrency, (p) => {
        sender?.send(EVENTS.OPT_PROGRESS, p)
      })
      return { ok: true, nodes }
    } catch (err) {
      return { ok: false, nodes: null, error: (err as Error).message }
    }
  })

  ipcMain.handle(IPC.OPT_REFINE_TOC, async (_e, currentToc: TocNodeInput[], configId: number | null) => {
    try {
      const refined = await refineStructure(currentToc as any, configId)
      return { ok: true, toc: refined }
    } catch (err) {
      return { ok: false, toc: null, error: (err as Error).message }
    }
  })

  ipcMain.handle(IPC.OPT_GENERATE_TOC, async (_e, rawText: string, configId: number | null) => {
    try {
      const toc = await generateTocFromText(rawText, configId)
      return { ok: true, toc }
    } catch (err) {
      return { ok: false, toc: null, error: (err as Error).message }
    }
  })
}
