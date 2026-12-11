import { readFile } from 'fs/promises'
import iconv from 'iconv-lite'
import jschardet from 'jschardet'
import mammoth from 'mammoth'
import { basename, extname } from 'path'
import { splitByTokens } from './tokenize'
import { countTokens } from './tokenize'
import { DEFAULT_TARGET_TOKENS } from '@shared/constants'
import type { BookFormat, TocNodeInput } from '@shared/types'

export interface ParsedBook {
  title: string
  format: BookFormat
  nodes: TocNodeInput[]
}

export async function parseFile(filePath: string): Promise<ParsedBook> {
  const ext = extname(filePath).toLowerCase()
  if (ext === '.docx') return parseDocx(filePath)
  if (ext === '.txt') return parseTxt(filePath)
  if (ext === '.md') return parseMd(filePath)
  throw new Error(`不支持的文件格式：${ext}`)
}

async function parseDocx(filePath: string): Promise<ParsedBook> {
  const buffer = await readFile(filePath)
  const result = await mammoth.convertToHtml({ buffer })
  const html = result.value
  const blocks = extractBlocksFromHtml(html)
  const title = basename(filePath, extname(filePath))
  const nodes = blocksToTree(blocks)
  if (nodes.length === 0) {
    const fullText = stripHtml(html)
    return { title, format: 'docx', nodes: subChunkFallback(fullText) }
  }
  return { title, format: 'docx', nodes: finalizeLevels(nodes) }
}

interface Block {
  level: number
  text: string
}

const CHAPTER_PATTERNS = [
  /^第[一二三四五六七八九十百千零〇两0-9]+[章节回卷部篇]/,
  /^Chapter\s+\d+/i,
  /^[一二三四五六七八九十]+、/,
  /^\d+[、.]\s/,
  /^\d+\.\d+/
]

function detectLevelByText(text: string): number {
  const t = text.trim()
  if (/^第[一二三四五六七八九十百千零〇两0-9]+[章卷部篇]/.test(t)) return 1
  if (/^第[一二三四五六七八九十百千零〇两0-9]+[节回]/.test(t)) return 2
  if (/^Chapter\s+\d+/i.test(t)) return 1
  if (/^\d+\.\d+\.\d+/.test(t)) return 3
  if (/^\d+\.\d+/.test(t)) return 2
  if (/^\d+[、.]\s/.test(t)) return 2
  if (/^[一二三四五六七八九十]+、/.test(t)) return 2
  return 0
}

function extractBlocksFromHtml(html: string): Block[] {
  const blocks: Block[] = []
  const re = /<(h[1-6]|p)[^>]*>([\s\S]*?)<\/\1>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) !== null) {
    const tag = m[1].toLowerCase()
    const inner = m[2]
    const text = stripHtml(inner).trim()
    if (!text) continue
    if (tag.startsWith('h')) {
      const level = parseInt(tag.slice(1), 10)
      blocks.push({ level, text })
    } else {
      const strongOnly = /^<strong>([\s\S]*?)<\/strong>$/i.test(inner.trim()) && stripHtml(inner).trim() === text
      const detected = detectLevelByText(text)
      if (strongOnly && detected > 0) {
        blocks.push({ level: detected, text })
      } else {
        blocks.push({ level: 0, text })
      }
    }
  }
  return blocks
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>(\n)?/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function parseTxt(filePath: string): Promise<ParsedBook> {
  const buffer = await readFile(filePath)
  const detected = jschardet.detect(buffer)
  let text: string
  const enc = (detected?.encoding || '').toLowerCase()
  if (enc.includes('utf') || buffer[0] === 0xef) {
    text = buffer.toString('utf8')
  } else if (enc && iconv.encodingExists(enc)) {
    text = iconv.decode(buffer, enc)
  } else {
    text = iconv.decode(buffer, 'gbk')
  }
  text = text.replace(/^\uFEFF/, '')
  const title = basename(filePath, extname(filePath))
  const lines = text.split(/\r?\n/)

  const headingLines: { line: string; level: number; index: number }[] = []
  lines.forEach((line, index) => {
    const t = line.trim()
    if (!t) return
    if (t.startsWith('---') && t.replace(/-/g, '').length === 0) return
    const lvl = detectLevelByText(t)
    if (lvl > 0 && t.length < 60) headingLines.push({ line: t, level: lvl, index })
  })

  let nodes: TocNodeInput[]
  if (headingLines.length >= 2) {
    nodes = buildTreeFromHeadings(lines, headingLines)
  } else {
    nodes = subChunkFallback(text)
  }
  return { title, format: 'txt', nodes: finalizeLevels(nodes) }
}

async function parseMd(filePath: string): Promise<ParsedBook> {
  const buffer = await readFile(filePath)
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '')
  const title = basename(filePath, extname(filePath))
  const lines = text.split(/\r?\n/)

  const headingLines: { line: string; level: number; index: number }[] = []
  const headingRe = /^(#{1,6})\s+(.+)$/
  lines.forEach((line, index) => {
    const m = line.match(headingRe)
    if (m) {
      headingLines.push({ line: m[2].trim(), level: m[1].length, index })
    }
  })

  let nodes: TocNodeInput[]
  if (headingLines.length >= 1) {
    nodes = buildTreeFromHeadings(lines, headingLines)
  } else {
    nodes = subChunkFallback(text)
  }
  return { title, format: 'md', nodes: finalizeLevels(nodes) }
}

function buildTreeFromHeadings(
  lines: string[],
  headings: { line: string; level: number; index: number }[]
): TocNodeInput[] {
  const root: TocNodeInput = { title: 'root', level: 0, content_text: '', children: [] }
  const stack: { node: TocNodeInput; level: number; index: number }[] = [{ node: root, level: 0, index: -1 }]

  for (let i = 0; i < headings.length; i++) {
    const h = headings[i]
    const nextIndex = i + 1 < headings.length ? headings[i + 1].index : lines.length
    const content = lines.slice(h.index + 1, nextIndex).join('\n').trim()
    const node: TocNodeInput = { title: h.line, level: h.level, content_text: content, children: [] }
    while (stack.length > 1 && stack[stack.length - 1].level >= h.level) stack.pop()
    const parent = stack[stack.length - 1].node
    parent.children!.push(node)
    stack.push({ node, level: h.level, index: h.index })
  }
  return root.children || []
}

function blocksToTree(blocks: Block[]): TocNodeInput[] {
  const root: TocNodeInput = { title: 'root', level: 0, content_text: '', children: [] }
  const stack: { node: TocNodeInput; level: number }[] = [{ node: root, level: 0 }]
  let pendingContent: string[] = []

  const flushContent = (into: TocNodeInput) => {
    if (pendingContent.length) {
      into.content_text = (into.content_text + '\n' + pendingContent.join('\n')).trim()
      pendingContent = []
    }
  }

  for (const b of blocks) {
    if (b.level > 0) {
      flushContent(stack[stack.length - 1].node)
      const node: TocNodeInput = { title: b.text, level: b.level, content_text: '', children: [] }
      while (stack.length > 1 && stack[stack.length - 1].level >= b.level) {
        flushContent(stack[stack.length - 1].node)
        stack.pop()
      }
      stack[stack.length - 1].node.children!.push(node)
      stack.push({ node, level: b.level })
    } else {
      pendingContent.push(b.text)
    }
  }
  flushContent(stack[stack.length - 1].node)
  while (stack.length > 1) {
    flushContent(stack[stack.length - 1].node)
    stack.pop()
  }
  return root.children || []
}

function subChunkFallback(text: string): TocNodeInput[] {
  if (!text.trim()) return [{ title: '未命名章节', level: 1, content_text: '' }]
  const chunks = splitByTokens(text, DEFAULT_TARGET_TOKENS, 100)
  return chunks.map((c, i) => ({
    title: `片段 ${i + 1}`,
    level: 1,
    content_text: c.trim()
  }))
}

function finalizeLevels(nodes: TocNodeInput[]): TocNodeInput[] {
  if (nodes.length === 0) return nodes
  const minLevel = Math.min(...nodes.map((n) => n.level || 1))
  const shift = 1 - minLevel
  const walk = (list: TocNodeInput[]) => {
    for (const n of list) {
      n.level = Math.max(1, n.level + shift)
      if (n.children?.length) walk(n.children)
      else delete n.children
      n.content_text = n.content_text || ''
    }
  }
  walk(nodes)
  return nodes
}

export function estimateNodeTokens(nodes: TocNodeInput[]): number {
  let total = 0
  const walk = (list: TocNodeInput[]) => {
    for (const n of list) {
      total += countTokens(n.title + '\n' + n.content_text)
      if (n.children?.length) walk(n.children)
    }
  }
  walk(nodes)
  return total
}
