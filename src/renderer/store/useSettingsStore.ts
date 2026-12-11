import { create } from 'zustand'
import type { AIConfig, AIConfigInput } from '@shared/types'

interface SettingsState {
  configs: AIConfig[]
  defaultConfigId: number | null
  optimConfigId: number | null
  noteConfigId: number | null
  embeddingConfigId: number | null
  embeddingModel: string
  panelWidths: { tree: number; note: number }
  theme: 'light' | 'dark'
  concurrency: number
  loading: boolean
  load: () => Promise<void>
  saveConfig: (input: AIConfigInput, id?: number) => Promise<AIConfig>
  deleteConfig: (id: number) => Promise<void>
  setDefault: (id: number) => Promise<void>
  testConfig: (id: number) => Promise<{ ok: boolean; message: string }>
  setOptimConfig: (id: number | null) => Promise<void>
  setNoteConfig: (id: number | null) => Promise<void>
  setEmbeddingConfig: (id: number | null) => Promise<void>
  setEmbeddingModel: (m: string) => Promise<void>
  setPanelWidths: (w: { tree: number; note: number }) => Promise<void>
  setTheme: (t: 'light' | 'dark') => Promise<void>
  setConcurrency: (n: number) => Promise<void>
  resolveConfigId: (role: 'optimize' | 'note' | 'embed') => number | null
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  configs: [],
  defaultConfigId: null,
  optimConfigId: null,
  noteConfigId: null,
  embeddingConfigId: null,
  embeddingModel: 'text-embedding-3-small',
  panelWidths: { tree: 280, note: 560 },
  theme: 'light',
  concurrency: 2,
  loading: false,

  load: async () => {
    set({ loading: true })
    const [configs, emb, all] = await Promise.all([
      window.api.aiConfig.list(),
      window.api.settings.get('embedding_model'),
      window.api.settings.getAll()
    ])
    const def = configs.find((c) => c.is_default) ?? configs[0] ?? null
    const treeW = Number(all['panel_tree_width'] ?? 280)
    const noteW = Number(all['panel_note_width'] ?? 560)
    const theme = (all['theme'] === 'dark' ? 'dark' : 'light') as 'light' | 'dark'
    const concurrency = Math.max(1, Number(all['concurrency'] ?? 2))
    const optimCid = all['optim_config_id'] ? Number(all['optim_config_id']) : null
    const noteCid = all['note_config_id'] ? Number(all['note_config_id']) : null
    const embCid = all['embedding_config_id'] ? Number(all['embedding_config_id']) : null
    set({
      configs,
      defaultConfigId: def?.id ?? null,
      optimConfigId: optimCid,
      noteConfigId: noteCid,
      embeddingConfigId: embCid,
      embeddingModel: emb || 'text-embedding-3-small',
      panelWidths: { tree: treeW, note: noteW },
      theme,
      concurrency,
      loading: false
    })
  },

  saveConfig: async (input, id) => {
    const saved = await window.api.aiConfig.save(input, id)
    await get().load()
    return saved
  },

  deleteConfig: async (id) => {
    await window.api.aiConfig.delete(id)
    await get().load()
  },

  setDefault: async (id) => {
    await window.api.aiConfig.setDefault(id)
    await get().load()
  },

  testConfig: (id) => window.api.aiConfig.test(id),

  setEmbeddingModel: async (m) => {
    await window.api.settings.set('embedding_model', m)
    set({ embeddingModel: m })
  },

  setPanelWidths: async (w) => {
    set({ panelWidths: w })
    await window.api.settings.set('panel_tree_width', String(w.tree))
    await window.api.settings.set('panel_note_width', String(w.note))
  },

  setTheme: async (t) => {
    set({ theme: t })
    await window.api.settings.set('theme', t)
  },

  setConcurrency: async (n) => {
    const v = Math.max(1, n)
    set({ concurrency: v })
    await window.api.settings.set('concurrency', String(v))
  },

  setOptimConfig: async (id) => {
    set({ optimConfigId: id })
    await window.api.settings.set('optim_config_id', id != null ? String(id) : '')
  },

  setNoteConfig: async (id) => {
    set({ noteConfigId: id })
    await window.api.settings.set('note_config_id', id != null ? String(id) : '')
  },

  setEmbeddingConfig: async (id) => {
    set({ embeddingConfigId: id })
    await window.api.settings.set('embedding_config_id', id != null ? String(id) : '')
  },

  resolveConfigId: (role) => {
    const s = get()
    const specific = role === 'optimize' ? s.optimConfigId : role === 'note' ? s.noteConfigId : s.embeddingConfigId
    return specific ?? s.defaultConfigId
  }
}))
