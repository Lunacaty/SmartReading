import { getDb } from './db'
import { getNode, getBookTitle } from './bookBuilder'
import { visionChat } from './ai/client'
import { multimodalPrompt } from './ai/prompts'
import type { ChatAttachment } from '@shared/types'

export async function solveMultimodal(
  configId: number | null,
  bookId: number,
  nodeId: number | null,
  userText: string,
  images: ChatAttachment[],
  signal?: AbortSignal
): Promise<{ content: string; model: string }> {
  const bookTitle = getBookTitle(bookId)
  let chapterNote = '（未指定章节或暂无笔记）'
  if (nodeId) {
    const node = getNode(nodeId)
    if (node) chapterNote = node.note_markdown || node.content_text || '（暂无笔记）'
  }
  const { system, user } = multimodalPrompt(bookTitle, chapterNote)
  const finalText = userText ? `${user}\n\n用户补充说明：${userText}` : user
  const imageUrls = images.map((i) => i.dataUrl)
  return visionChat({ configId, system, text: finalText, imageUrls, signal })
}

export function saveMultimodalRecord(
  bookId: number,
  nodeId: number | null,
  question: string,
  answer: string,
  model: string | null,
  images: ChatAttachment[]
): void {
  getDb()
    .prepare(
      `INSERT INTO chat_history (book_id, node_id, role, content, model, tokens_in, tokens_out, context_node_ids, attachments, timestamp)
       VALUES (?, ?, 'user', ?, ?, NULL, NULL, NULL, ?, ?)`
    )
    .run(bookId, nodeId, question, model, JSON.stringify(images), Date.now())
  getDb()
    .prepare(
      `INSERT INTO chat_history (book_id, node_id, role, content, model, tokens_in, tokens_out, context_node_ids, attachments, timestamp)
       VALUES (?, ?, 'assistant', ?, ?, NULL, NULL, NULL, NULL, ?)`
    )
    .run(bookId, nodeId, answer, model, Date.now())
}
