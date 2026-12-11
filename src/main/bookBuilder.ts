import { getDb } from './db'
import { countTokens } from './tokenize'
import { parseFile } from './fileParser'
import type { Book, TocNode, TocNodeInput, BookFormat, CreateMethod } from '@shared/types'

const now = () => Date.now()

export function listBooks(): Book[] {
  return getDb().prepare('SELECT * FROM books ORDER BY updated_at DESC').all() as Book[]
}

export function getBook(id: number): Book | null {
  return getDb().prepare('SELECT * FROM books WHERE id = ?').get(id) as Book | null
}

export function deleteBook(id: number): void {
  getDb().prepare('DELETE FROM books WHERE id = ?').run(id)
}

export function updateBook(id: number, patch: Partial<Pick<Book, 'title' | 'cover_path' | 'last_opened_node_id' | 'ai_config_id'>>): void {
  const book = getBook(id)
  if (!book) return
  const next: Book = { ...book, ...patch, updated_at: now() }
  getDb()
    .prepare('UPDATE books SET title=?, cover_path=?, last_opened_node_id=?, ai_config_id=?, updated_at=? WHERE id=?')
    .run(next.title, next.cover_path, next.last_opened_node_id, next.ai_config_id, next.updated_at, id)
}

export async function importParsedBook(filePath: string): Promise<Book> {
  const parsed = await parseFile(filePath)
  return createBook(parsed.title, parsed.format, 'auto_parse', parsed.nodes, filePath)
}

export function createManualBook(title: string, nodes: TocNodeInput[]): Book {
  return createBook(title, 'manual', 'manual_structure', nodes, null)
}

function createBook(
  title: string,
  format: BookFormat,
  method: CreateMethod,
  nodes: TocNodeInput[],
  filePath: string | null
): Book {
  const db = getDb()
  const ts = now()
  const info = db
    .prepare('INSERT INTO books (title, file_path, format, create_method, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(title, filePath, format, method, ts, ts)
  const bookId = info.lastInsertRowid as number
  insertTocTree(bookId, nodes, null, 0)
  return getBook(bookId)!
}

function insertTocTree(bookId: number, nodes: TocNodeInput[], parentId: number | null, startOrder: number): void {
  const db = getDb()
  const stmt = db.prepare(
    `INSERT INTO toc_nodes (book_id, parent_id, title, level, ord, content_text, content_tokens, note_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'none')`
  )
  let ord = startOrder
  for (const n of nodes) {
    const tokens = countTokens(n.title + '\n' + n.content_text)
    const info = stmt.run(bookId, parentId, n.title, n.level, ord, n.content_text, tokens)
    const id = info.lastInsertRowid as number
    ord++
    if (n.children?.length) insertTocTree(bookId, n.children, id, 0)
  }
}

export interface TocNodeRow extends TocNode {
  children?: TocNodeRow[]
}

export function getToc(bookId: number): TocNodeRow[] {
  const rows = getDb()
    .prepare('SELECT * FROM toc_nodes WHERE book_id = ? ORDER BY ord ASC, id ASC')
    .all(bookId) as TocNode[]
  return buildTree(rows)
}

function buildTree(rows: TocNode[]): TocNodeRow[] {
  const map = new Map<number, TocNodeRow>()
  const roots: TocNodeRow[] = []
  for (const r of rows) map.set(r.id, { ...r, children: [] })
  for (const r of rows) {
    const node = map.get(r.id)!
    if (r.parent_id && map.has(r.parent_id)) {
      map.get(r.parent_id)!.children!.push(node)
    } else {
      roots.push(node)
    }
  }
  const sortRec = (list: TocNodeRow[]) => {
    list.sort((a, b) => a.ord - b.ord || a.id - b.id)
    for (const n of list) if (n.children?.length) sortRec(n.children)
  }
  sortRec(roots)
  return roots
}

export function getNode(nodeId: number): TocNode | null {
  return getDb().prepare('SELECT * FROM toc_nodes WHERE id = ?').get(nodeId) as TocNode | null
}

export function getNodeContent(nodeId: number): { source: string; note: string | null } | null {
  const row = getDb()
    .prepare('SELECT content_text, note_markdown FROM toc_nodes WHERE id = ?')
    .get(nodeId) as { content_text: string; note_markdown: string | null } | null
  if (!row) return null
  return { source: row.content_text, note: row.note_markdown }
}

export function updateNode(nodeId: number, patch: { title?: string; content_text?: string; note_markdown?: string }): void {
  const node = getNode(nodeId)
  if (!node) return
  const title = patch.title ?? node.title
  const content = patch.content_text ?? node.content_text
  const note = patch.note_markdown ?? node.note_markdown
  const tokens = countTokens(title + '\n' + content)
  getDb()
    .prepare('UPDATE toc_nodes SET title=?, content_text=?, content_tokens=?, note_markdown=? WHERE id=?')
    .run(title, content, tokens, note, nodeId)
}

export function addNode(bookId: number, parentId: number | null, title: string, level: number, content: string): TocNode {
  const db = getDb()
  const maxOrd = db
    .prepare('SELECT COALESCE(MAX(ord), -1) AS m FROM toc_nodes WHERE book_id = ? AND parent_id IS ?')
    .get(bookId, parentId) as { m: number }
  const ord = maxOrd.m + 1
  const tokens = countTokens(title + '\n' + content)
  const info = db
    .prepare(
      `INSERT INTO toc_nodes (book_id, parent_id, title, level, ord, content_text, content_tokens, note_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'none')`
    )
    .run(bookId, parentId, title, level, ord, content, tokens)
  return getNode(info.lastInsertRowid as number)!
}

export function deleteNode(nodeId: number): void {
  getDb().prepare('DELETE FROM toc_nodes WHERE id = ?').run(nodeId)
}

export function moveNode(nodeId: number, parentId: number | null, newOrd: number): void {
  const node = getNode(nodeId)
  if (!node) return
  getDb().prepare('UPDATE toc_nodes SET parent_id=?, ord=? WHERE id=?').run(parentId, newOrd, nodeId)
  if (parentId !== node.parent_id) {
    const parent = parentId ? getNode(parentId) : null
    const level = parent ? parent.level + 1 : 1
    getDb().prepare('UPDATE toc_nodes SET level=? WHERE id=?').run(level, nodeId)
  }
}

export function reorderSiblings(bookId: number, parentId: number | null): void {
  const rows = getDb()
    .prepare('SELECT id FROM toc_nodes WHERE book_id = ? AND parent_id IS ? ORDER BY ord ASC, id ASC')
    .all(bookId, parentId) as { id: number }[]
  const stmt = getDb().prepare('UPDATE toc_nodes SET ord=? WHERE id=?')
  rows.forEach((r, i) => stmt.run(i, r.id))
}

export function getBookPath(bookId: number): string | null {
  const b = getBook(bookId)
  return b?.file_path ?? null
}

export function getBookTitle(bookId: number): string {
  return getBook(bookId)?.title ?? ''
}

export function fixTocLevels(bookId: number): void {
  const db = getDb()
  const roots = db.prepare('SELECT id FROM toc_nodes WHERE book_id = ? AND parent_id IS NULL ORDER BY ord').all(bookId) as { id: number }[]
  const update = db.prepare('UPDATE toc_nodes SET level = ? WHERE id = ?')
  const fixRecursive = (parentId: number | null, parentLevel: number) => {
    const children = db.prepare('SELECT id FROM toc_nodes WHERE book_id = ? AND parent_id IS ? ORDER BY ord').all(bookId, parentId) as { id: number }[]
    for (const c of children) {
      update.run(parentLevel + 1, c.id)
      fixRecursive(c.id, parentLevel + 1)
    }
  }
  for (const r of roots) {
    update.run(1, r.id)
    fixRecursive(r.id, 1)
  }
}
