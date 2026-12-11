import { create } from 'zustand'
import type { NoteGenProgress, NoteVersion } from '@shared/types'

interface NoteProgressEntry extends NoteGenProgress {
  batchId: string
  nodeId: number
}

interface NoteState {
  batchRunning: boolean
  batchId: string | null
  progress: Record<number, NoteProgressEntry>
  versions: NoteVersion[]
  loadingVersions: boolean
  generatingNodeIds: Set<number>
  streamingNodeId: number | null
  streamingNoteText: string

  startBatch: (nodeIds: number[], configId: number | null, concurrency?: number, contentOverrides?: Record<number, string>) => Promise<string>
  cancelBatch: () => Promise<void>
  generateOne: (nodeId: number, configId?: number | null) => Promise<string>
  generateStream: (nodeId: number, configId: number | null) => Promise<string | null>
  applyProgress: (p: NoteProgressEntry) => void
  saveNote: (nodeId: number, markdown: string) => Promise<void>
  loadVersions: (nodeId: number) => Promise<void>
  restoreVersion: (versionId: number) => Promise<void>
  resetProgress: () => void
}

let unsubProgress: (() => void) | null = null

export const useNoteStore = create<NoteState>((set, get) => ({
  batchRunning: false,
  batchId: null,
  progress: {},
  versions: [],
  loadingVersions: false,
  generatingNodeIds: new Set(),
  streamingNodeId: null,
  streamingNoteText: '',

  startBatch: async (nodeIds, configId, concurrency, contentOverrides) => {
    if (!unsubProgress) {
      unsubProgress = window.api.note.onProgress((p) => get().applyProgress(p))
    }
    set({ batchRunning: true })
    const res = await window.api.note.generateBatch(nodeIds, configId, concurrency ?? 2, contentOverrides ?? null)
    set({ batchRunning: false, batchId: null })
    if (!res.ok) throw new Error(res.error ?? '批量生成失败')
    return res.batchId
  },

  cancelBatch: async () => {
    const id = get().batchId
    if (id) await window.api.note.cancelBatch(id)
    set({ batchRunning: false, batchId: null })
  },

  generateOne: async (nodeId, configId) => {
    set((s) => {
      const ids = new Set(s.generatingNodeIds)
      ids.add(nodeId)
      return { generatingNodeIds: ids, streamingNodeId: nodeId, streamingNoteText: '' }
    })
    const unsub = window.api.note.onDelta((d) => {
      if (d.nodeId === nodeId) {
        set((s) => ({ streamingNoteText: s.streamingNoteText + d.delta }))
      }
    })
    try {
      const res = await window.api.note.generateStream(nodeId, configId ?? null)
      if (res.ok && res.markdown) return res.markdown
      throw new Error(res.error || '生成失败')
    } finally {
      unsub()
      set((s) => {
        const ids = new Set(s.generatingNodeIds)
        ids.delete(nodeId)
        return { generatingNodeIds: ids, streamingNodeId: null, streamingNoteText: '' }
      })
    }
  },

  generateStream: async (nodeId, configId) => {
    set((s) => {
      const ids = new Set(s.generatingNodeIds)
      ids.add(nodeId)
      return { generatingNodeIds: ids, streamingNodeId: nodeId, streamingNoteText: '' }
    })
    const unsub = window.api.note.onDelta((d) => {
      if (d.nodeId === nodeId) {
        set((s) => ({ streamingNoteText: s.streamingNoteText + d.delta }))
      }
    })
    try {
      const res = await window.api.note.generateStream(nodeId, configId)
      if (res.ok && res.markdown) return res.markdown
      throw new Error(res.error || '生成失败')
    } finally {
      unsub()
      set((s) => {
        const ids = new Set(s.generatingNodeIds)
        ids.delete(nodeId)
        return { generatingNodeIds: ids, streamingNodeId: null, streamingNoteText: '' }
      })
    }
  },

  applyProgress: (p) => {
    set((s) => {
      const progress = { ...s.progress, [p.nodeId]: p }
      const ids = new Set(s.generatingNodeIds)
      if (p.status === 'generating') ids.add(p.nodeId)
      else ids.delete(p.nodeId)
      const batchRunning = p.status === 'generating' || s.batchRunning
      return { progress, generatingNodeIds: ids, batchRunning }
    })
  },

  saveNote: async (nodeId, markdown) => {
    await window.api.note.save(nodeId, markdown)
  },

  loadVersions: async (nodeId) => {
    set({ loadingVersions: true })
    const versions = await window.api.note.getVersions(nodeId)
    set({ versions, loadingVersions: false })
  },

  restoreVersion: async (versionId) => {
    await window.api.note.restoreVersion(versionId)
  },

  resetProgress: () => set({ progress: {}, batchRunning: false, batchId: null })
}))
