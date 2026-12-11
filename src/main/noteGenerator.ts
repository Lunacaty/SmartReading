import pLimit from 'p-limit'
import { getDb } from './db'
import { getNode } from './bookBuilder'
import { chat, chatStream, resolveConfig } from './ai/client'
import { notePrompt } from './ai/prompts'
import type { NoteGenProgress, NoteVersion, NoteStatus } from '@shared/types'

const batchControllers = new Map<string, AbortController>()

function setNoteStatus(nodeId: number, status: NoteStatus, model?: string): void {
  if (model) {
    getDb().prepare('UPDATE toc_nodes SET note_status=?, note_model=?, note_updated_at=? WHERE id=?').run(status, model, Date.now(), nodeId)
  } else {
    getDb().prepare('UPDATE toc_nodes SET note_status=?, note_updated_at=? WHERE id=?').run(status, Date.now(), nodeId)
  }
}

function saveNoteVersion(nodeId: number, markdown: string, model: string | null): void {
  getDb()
    .prepare('INSERT INTO note_versions (node_id, markdown, model, created_at) VALUES (?, ?, ?, ?)')
    .run(nodeId, markdown, model, Date.now())
}

export async function generateNote(nodeId: number, configId?: number | null): Promise<string> {
  const node = getNode(nodeId)
  if (!node) throw new Error('节点不存在')
  const { resolved, config } = resolveConfig(configId ?? null)
  setNoteStatus(nodeId, 'generating', config.model)
  try {
    const { system, user } = notePrompt(node.title, node.content_text || '（本章无原文内容）')
    const { content, model } = await chat({ configId, system, messages: [{ role: 'user', content: user }] })
    const markdown = content.trim()
    getDb()
      .prepare('UPDATE toc_nodes SET note_markdown=?, note_status=?, note_model=?, note_updated_at=? WHERE id=?')
      .run(markdown, 'done', model, Date.now(), nodeId)
    saveNoteVersion(nodeId, markdown, model)
    return markdown
  } catch (err) {
    setNoteStatus(nodeId, 'failed', resolved.model)
    throw err
  }
}

export async function generateNoteStream(
  nodeId: number,
  configId: number | null,
  onDelta: (delta: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const node = getNode(nodeId)
  if (!node) throw new Error('节点不存在')
  const { resolved, config } = resolveConfig(configId ?? null)
  setNoteStatus(nodeId, 'generating', config.model)
  let full = ''
  try {
    const { system, user } = notePrompt(node.title, node.content_text || '（本章无原文内容）')
    for await (const delta of chatStream({ configId, system, signal, messages: [{ role: 'user', content: user }] })) {
      if (signal?.aborted) break
      full += delta
      onDelta(delta)
    }
    if (signal?.aborted) {
      setNoteStatus(nodeId, 'none')
      throw new Error('aborted')
    }
    const markdown = full.trim()
    getDb()
      .prepare('UPDATE toc_nodes SET note_markdown=?, note_status=?, note_model=?, note_updated_at=? WHERE id=?')
      .run(markdown, 'done', config.model, Date.now(), nodeId)
    saveNoteVersion(nodeId, markdown, config.model)
    return markdown
  } catch (err) {
    if (signal?.aborted) {
      setNoteStatus(nodeId, 'none')
    } else {
      setNoteStatus(nodeId, 'failed', resolved.model)
    }
    throw err
  }
}

export async function generateBatch(
  batchId: string,
  nodeIds: number[],
  configId: number | null,
  concurrency: number,
  contentOverrides: Record<number, string> | null,
  onProgress: (p: NoteGenProgress) => void
): Promise<void> {
  const controller = new AbortController()
  batchControllers.set(batchId, controller)
  const limit = pLimit(Math.max(1, concurrency))
  const tasks = nodeIds.map((id) =>
    limit(async () => {
      if (controller.signal.aborted) return
      const node = getNode(id)
      if (!node) return
      onProgress({ nodeId: id, status: 'generating' })
      const contentText = (contentOverrides?.[id] ?? node.content_text) || '（本章无原文内容）'
      try {
        const { system, user } = notePrompt(node.title, contentText)
        const { content, model } = await chat({ configId, system, signal: controller.signal, messages: [{ role: 'user', content: user }] })
        const markdown = content.trim()
        getDb()
          .prepare('UPDATE toc_nodes SET note_markdown=?, note_status=?, note_model=?, note_updated_at=? WHERE id=?')
          .run(markdown, 'done', model, Date.now(), id)
        saveNoteVersion(id, markdown, model)
        onProgress({ nodeId: id, status: 'done' })
      } catch (err) {
        if (controller.signal.aborted) {
          setNoteStatus(id, 'none')
          onProgress({ nodeId: id, status: 'none' })
          return
        }
        setNoteStatus(id, 'failed')
        onProgress({ nodeId: id, status: 'failed', error: (err as Error).message })
      }
    })
  )
  await Promise.allSettled(tasks)
  batchControllers.delete(batchId)
}

export function cancelBatch(batchId: string): void {
  const c = batchControllers.get(batchId)
  if (c) c.abort()
}

export function saveNote(nodeId: number, markdown: string): void {
  const node = getNode(nodeId)
  const model = node?.note_model ?? null
  getDb()
    .prepare('UPDATE toc_nodes SET note_markdown=?, note_status=?, note_updated_at=? WHERE id=?')
    .run(markdown, 'done', Date.now(), nodeId)
  saveNoteVersion(nodeId, markdown, model)
}

export function getNoteVersions(nodeId: number): NoteVersion[] {
  return getDb()
    .prepare('SELECT * FROM note_versions WHERE node_id = ? ORDER BY created_at DESC')
    .all(nodeId) as NoteVersion[]
}

export function restoreNoteVersion(versionId: number): void {
  const v = getDb().prepare('SELECT * FROM note_versions WHERE id = ?').get(versionId) as NoteVersion | undefined
  if (!v) return
  getDb()
    .prepare('UPDATE toc_nodes SET note_markdown=?, note_status=?, note_updated_at=? WHERE id=?')
    .run(v.markdown, 'done', Date.now(), v.node_id)
}
