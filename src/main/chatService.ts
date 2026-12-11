import { getDb } from './db'
import { getNode, getBookTitle } from './bookBuilder'
import { chatStream, resolveConfig } from './ai/client'
import { chatPrompt } from './ai/prompts'
import { ragSearch, getRagContext } from './embeddings'
import type { ChatMessage, ChatAttachment } from '@shared/types'

const chatControllers = new Map<string, AbortController>()

export async function sendChatStream(
  chatId: string,
  bookId: number,
  nodeId: number | null,
  question: string,
  useRag: boolean,
  configId: number | null,
  onDelta: (delta: string) => void,
  signal?: AbortSignal
): Promise<{ content: string; model: string; contextNodeIds: number[] }> {
  const controller = new AbortController()
  chatControllers.set(chatId, controller)
  const combined = mergeSignals(controller.signal, signal)

  const bookTitle = getBookTitle(bookId)
  let chapterTitle = '（未指定章节）'
  let sourceText = ''
  let noteMarkdown = ''
  let contextNodeIds: number[] = []

  if (nodeId) {
    const node = getNode(nodeId)
    if (node) {
      chapterTitle = node.title
      sourceText = node.content_text || ''
      noteMarkdown = node.note_markdown || ''
    }
  }

  let ragContext = ''
  if (useRag) {
    try {
      const results = await ragSearch(bookId, question, 3, configId, nodeId ?? undefined)
      contextNodeIds = results.map((r) => r.nodeId)
      ragContext = getRagContext(bookId, contextNodeIds)
    } catch {
      ragContext = ''
    }
  }

  const { system, user } = chatPrompt(bookTitle, chapterTitle, sourceText, noteMarkdown + (ragContext ? `\n\n相关章节参考：\n${ragContext}` : ''), question)
  const { resolved, config } = resolveConfig(configId)

  getDb()
    .prepare(
      `INSERT INTO chat_history (book_id, node_id, role, content, model, context_node_ids, attachments, timestamp)
       VALUES (?, ?, 'user', ?, ?, ?, NULL, ?)`
    )
    .run(bookId, nodeId, question, config.model, contextNodeIds.length ? JSON.stringify(contextNodeIds) : null, Date.now())

  let full = ''
  try {
    for await (const delta of chatStream({ configId, system, messages: [{ role: 'user', content: user }], signal: combined })) {
      if (controller.signal.aborted) break
      full += delta
      onDelta(delta)
    }
  } catch (err) {
    chatControllers.delete(chatId)
    throw err
  }

  getDb()
    .prepare(
      `INSERT INTO chat_history (book_id, node_id, role, content, model, context_node_ids, attachments, timestamp)
       VALUES (?, ?, 'assistant', ?, ?, ?, NULL, ?)`
    )
    .run(bookId, nodeId, full, config.model, contextNodeIds.length ? JSON.stringify(contextNodeIds) : null, Date.now())

  chatControllers.delete(chatId)
  return { content: full, model: config.model, contextNodeIds }
}

function mergeSignals(a: AbortSignal, b?: AbortSignal): AbortSignal {
  if (!b) return a
  const ctrl = new AbortController()
  const onAbort = () => ctrl.abort()
  a.addEventListener('abort', onAbort)
  b.addEventListener('abort', onAbort)
  return ctrl.signal
}

export function cancelChat(chatId: string): void {
  const c = chatControllers.get(chatId)
  if (c) c.abort()
}

export function chatHistory(bookId: number, nodeId: number | null): ChatMessage[] {
  const rows = nodeId
    ? (getDb().prepare('SELECT * FROM chat_history WHERE book_id = ? AND node_id = ? ORDER BY timestamp ASC').all(bookId, nodeId) as ChatMessage[])
    : (getDb().prepare('SELECT * FROM chat_history WHERE book_id = ? ORDER BY timestamp ASC').all(bookId) as ChatMessage[])
  return rows.map(parseRow)
}

export function clearChat(bookId: number, nodeId: number | null): void {
  if (nodeId) getDb().prepare('DELETE FROM chat_history WHERE book_id = ? AND node_id = ?').run(bookId, nodeId)
  else getDb().prepare('DELETE FROM chat_history WHERE book_id = ?').run(bookId)
}

function parseRow(r: ChatMessage): ChatMessage {
  if (typeof r.context_node_ids === 'string') {
    try {
      r.context_node_ids = JSON.parse(r.context_node_ids as unknown as string)
    } catch {
      r.context_node_ids = null
    }
  }
  if (typeof r.attachments === 'string') {
    try {
      r.attachments = JSON.parse(r.attachments as unknown as string)
    } catch {
      r.attachments = null
    }
  }
  return r
}

export function saveMultimodalChat(
  bookId: number,
  nodeId: number | null,
  question: string,
  images: ChatAttachment[],
  answer: string,
  model: string | null
): void {
  getDb()
    .prepare(
      `INSERT INTO chat_history (book_id, node_id, role, content, model, context_node_ids, attachments, timestamp)
       VALUES (?, ?, 'user', ?, ?, NULL, ?, ?)`
    )
    .run(bookId, nodeId, question, model, JSON.stringify(images), Date.now())
  getDb()
    .prepare(
      `INSERT INTO chat_history (book_id, node_id, role, content, model, context_node_ids, attachments, timestamp)
       VALUES (?, ?, 'assistant', ?, ?, NULL, NULL, ?)`
    )
    .run(bookId, nodeId, answer, model, Date.now())
}
