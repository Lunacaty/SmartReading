import { getDb } from './db'
import { embeddingsForModel } from './ai/client'
import { getSetting } from './settingsStore'
import type { TocNode, RagResult } from '@shared/types'

const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small'

function float32ToBlob(vec: number[]): Buffer {
  const buf = Buffer.alloc(vec.length * 4)
  for (let i = 0; i < vec.length; i++) buf.writeFloatLE(vec[i], i * 4)
  return buf
}

function blobToFloat32(buf: Uint8Array | null): Float32Array | null {
  if (!buf || buf.length === 0) return null
  const b = Buffer.from(buf as unknown as ArrayBuffer)
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4)
}

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0
  let na = 0
  let nb = 0
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

export async function buildEmbeddings(bookId: number, configId: number | null, signal?: AbortSignal): Promise<{ total: number; done: number }> {
  const model = getSetting('embedding_model') || DEFAULT_EMBEDDING_MODEL
  const db = getDb()
  const nodes = db
    .prepare(`SELECT id, title, content_text, note_markdown FROM toc_nodes WHERE book_id = ? AND content_text != '' ORDER BY id`)
    .all(bookId) as { id: number; title: string; content_text: string; note_markdown: string | null }[]

  const pending = nodes.filter((n) => true)
  let done = 0
  const batchSize = 16
  const updateStmt = db.prepare('UPDATE toc_nodes SET embedding=?, embedding_model=?, embedding_status=? WHERE id=?')

  for (let i = 0; i < pending.length; i += batchSize) {
    if (signal?.aborted) break
    const slice = pending.slice(i, i + batchSize)
    const texts = slice.map((n) => `${n.title}\n${n.note_markdown || n.content_text}`.slice(0, 4000))
    try {
      const vectors = await embeddingsForModel(configId, model, texts, signal)
      const tx = db.transaction(() => {
        for (let j = 0; j < slice.length; j++) {
          updateStmt.run(float32ToBlob(vectors[j]), model, 'done', slice[j].id)
          done++
        }
      })
      tx()
    } catch (err) {
      const tx = db.transaction(() => {
        for (const s of slice) updateStmt.run(null, model, 'failed', s.id)
      })
      tx()
      if (!signal?.aborted) throw err
    }
  }
  return { total: pending.length, done }
}

export async function ragSearch(
  bookId: number,
  query: string,
  topK = 3,
  configId: number | null = null,
  excludeNodeId?: number
): Promise<RagResult[]> {
  const model = getSetting('embedding_model') || DEFAULT_EMBEDDING_MODEL
  const db = getDb()
  const queryVec = (await embeddingsForModel(configId, model, [query]))[0]
  if (!queryVec) return []
  const qf32 = new Float32Array(queryVec)
  const rows = db
    .prepare(`SELECT id, title, content_text, note_markdown, embedding FROM toc_nodes WHERE book_id = ? AND embedding IS NOT NULL`)
    .all(bookId) as { id: number; title: string; content_text: string; note_markdown: string | null; embedding: Uint8Array }[]

  const scored: RagResult[] = []
  for (const r of rows) {
    if (excludeNodeId && r.id === excludeNodeId) continue
    const vec = blobToFloat32(r.embedding)
    if (!vec) continue
    const score = cosine(qf32, vec)
    const snippet = (r.note_markdown || r.content_text || '').slice(0, 200)
    scored.push({ nodeId: r.id, title: r.title, score, snippet })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, topK)
}

export function embeddingsStatus(bookId: number): { total: number; done: number; failed: number } {
  const db = getDb()
  const total = (db.prepare('SELECT COUNT(*) AS c FROM toc_nodes WHERE book_id = ? AND content_text != ""').get(bookId) as { c: number }).c
  const done = (db.prepare("SELECT COUNT(*) AS c FROM toc_nodes WHERE book_id = ? AND embedding_status = 'done'").get(bookId) as { c: number }).c
  const failed = (db.prepare("SELECT COUNT(*) AS c FROM toc_nodes WHERE book_id = ? AND embedding_status = 'failed'").get(bookId) as { c: number }).c
  return { total, done, failed }
}

export function getRagContext(bookId: number, nodeIds: number[]): string {
  if (!nodeIds.length) return ''
  const db = getDb()
  const placeholders = nodeIds.map(() => '?').join(',')
  const rows = db
    .prepare(`SELECT title, note_markdown, content_text FROM toc_nodes WHERE id IN (${placeholders})`)
    .all(...nodeIds) as { title: string; note_markdown: string | null; content_text: string }[]
  return rows
    .map((r) => `【${r.title}】\n${r.note_markdown || r.content_text || ''}`)
    .join('\n\n---\n\n')
}

export function getNodeForRag(nodeId: number): TocNode | null {
  return db_getNode(nodeId)
}

function db_getNode(nodeId: number): TocNode | null {
  return getDb().prepare('SELECT * FROM toc_nodes WHERE id = ?').get(nodeId) as TocNode | null
}
