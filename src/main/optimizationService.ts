import { readFile } from 'fs/promises'
import iconv from 'iconv-lite'
import jschardet from 'jschardet'
import mammoth from 'mammoth'
import pLimit from 'p-limit'
import { splitByTokens } from './tokenize'
import { chat } from './ai/client'
import type { TocNodeInput } from '@shared/types'

export interface OptimProgress {
  stage: 'reading' | 'discovering' | 'optimizing' | 'done' | 'error'
  message: string
  current?: number
  total?: number
}

const UNMATCHED_KEY = '__unmatched__'

interface TocEntry {
  title: string
  level: number
  children?: TocEntry[]
}

export async function readPlainText(filePath: string): Promise<string> {
  const ext = filePath.split('.').pop()?.toLowerCase()
  const buffer = await readFile(filePath)

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer })
    return result.value
  }

  const detected = jschardet.detect(buffer)
  const encRaw = (detected?.encoding || '').toLowerCase()
  const enc = encRaw || 'utf8'

  if (enc.includes('utf') || buffer[0] === 0xef) {
    return buffer.toString('utf8').replace(/^\uFEFF/, '')
  }
  if (iconv.encodingExists(enc)) return iconv.decode(buffer, enc)
  return iconv.decode(buffer, 'gbk')
}

export async function discoverStructure(
  filePath: string,
  configId: number | null,
  onProgress: (p: OptimProgress) => void
): Promise<TocEntry[]> {
  onProgress({ stage: 'reading', message: '读取文件…' })
  const text = await readPlainText(filePath)
  const chunks = splitByTokens(text, 3000, 200)
  const sample = chunks.slice(0, Math.min(6, chunks.length))

  onProgress({ stage: 'discovering', message: `正在分析文档结构（共 ${sample.length} 个片段）…` })

  const { content } = await chat({
    configId,
    messages: [
      { role: 'system', content: '提取章节目录 JSON，含 title/level/children' },
      { role: 'user', content: sample.map((c, i) => `===片段${i + 1}===\n${c}`).join('\n\n') }
    ],
    temperature: 0.1,
    max_tokens: 16384
  })
  try { return fixLevels(extractTocJson(content)) } catch { return [] }
}

export async function generateTocFromText(
  rawText: string,
  configId: number | null
): Promise<TocEntry[]> {
  const system = `你是一位文档目录提取专家。用户提供了一段含有 OCR 噪声的目录文本。请从中提取出结构化的章节目录。

严格清理规则（必须逐条执行）：
1. 删除所有纯装饰符号和 OCR 噪声：
   - 连续的点号"．．．．．．"（目录引导符/leader dots）
   - 反斜杠"＼"、"\\"
   - 项目符号"•"、"●"、"·"、"－"
   - 全角/半角混淆的字母数字（如全角"ｌ"→半角"1"）
2. 删除所有页码：每行末尾的数字（可能前后有空格/符号）
3. 保留所有章节、附录条目（附录、参考文献、推荐读物、习题等也应保留为独立条目）
4. 只保留有意义的章节标题文本，清理后单条标题应在 2~60 字之间
5. OCR 常见错字修正：第—章→第一章、l→1（在数字上下文中）、．→.
6. 输出 JSON 树，每个节点含 title 和 children（可选）。不需要 level 字段，软件会根据嵌套深度自动计算层级。

输出示例：
[{"title":"第一章 引言","children":[{"title":"1.1 背景"},{"title":"1.2 目标"}]}]

仅输出 JSON。`

  const { content } = await chat({
    configId,
    messages: [{ role: 'system', content: system }, { role: 'user', content: rawText }],
    temperature: 0.1,
    max_tokens: 16384
  })
  try { return fixLevels(extractTocJson(content)) } catch { return rawTextToFlatToc(rawText) }
}

function fixLevels(toc: TocEntry[], parentLevel: number = 0): TocEntry[] {
  for (const n of toc) {
    n.level = parentLevel + 1
    if (n.children?.length) fixLevels(n.children, n.level)
  }
  return toc
}

function tocToCleanJson(toc: TocEntry[]): string {
  const clean = toc.map(({ title, level, children }) => ({
    title, level,
    ...(children?.length ? { children: tocToCleanArr(children) } : {})
  }))
  return JSON.stringify(clean, null, 2)
}
function tocToCleanArr(children: TocEntry[]): any[] {
  return children.map(({ title, level, children }) => ({
    title, level,
    ...(children?.length ? { children: tocToCleanArr(children) } : {})
  }))
}

export async function optimizeContent(
  filePath: string,
  toc: TocEntry[],
  configId: number | null,
  concurrency: number,
  onProgress: (p: OptimProgress) => void
): Promise<TocNodeInput[]> {
  onProgress({ stage: 'reading', message: '读取文件…' })
  const text = await readPlainText(filePath)
  console.log('[OptService] text length:', text.length)

  const flat = flattenToc(toc)
  const tocJson = tocToCleanJson(toc)
  const leafCount = countLeafNodes(toc)
  console.log('[OptService] flat sections:', flat.length, 'leaf nodes:', leafCount)

  const blockSize = leafCount > 0 ? Math.max(100, Math.floor(text.length / leafCount)) : 2500
  console.log('[OptService] block size:', blockSize, 'chars')
  const blocks = splitByChars(text, blockSize)

  const assigned = new Map<string, string[]>()
  const unmatchedBucket: string[] = []
  const UNMATCHED_KEY = '__unmatched__'
  for (const f of flat) {
    if (!assigned.has(f.key)) assigned.set(f.key, [])
  }
  console.log('[OptService] assigned keys:', assigned.size)

  onProgress({ stage: 'optimizing', message: `第1轮：分块归类（${blocks.length} 块，块长 ${blockSize} 字）…`, current: 0, total: blocks.length })

  const limit = pLimit(Math.max(1, concurrency))
  let done1 = 0

  const tasks = blocks.map((block, i) =>
    limit(async () => {
      const prev = i > 0 ? blocks[i - 1] : ''
      const next = i < blocks.length - 1 ? blocks[i + 1] : ''
      const matched = await processBlockWithRetry(block, prev, next, tocJson, flat, configId, 2)
      if (matched.size > 0) {
        for (const [key, texts] of matched) {
          const arr = assigned.get(key)
          if (arr) arr.push(...texts)
        }
      }
      done1++
      onProgress({ stage: 'optimizing', message: `第1轮 ${done1}/${blocks.length}`, current: done1, total: blocks.length })
    })
  )

  await Promise.allSettled(tasks)

  const sectionsWithContent = flat.filter((f) => {
    const frags = assigned.get(f.key)
    return frags && frags.length > 0
  })
  if (unmatchedBucket.length > 0) {
    sectionsWithContent.push({ key: UNMATCHED_KEY, title: '未归类内容' })
  }
  console.log('[OptService] sections with content:', sectionsWithContent.length, 'of', flat.length, 'total flat sections')
  console.log('[OptService] section titles with content:', sectionsWithContent.map(f => f.title).slice(0, 10))

  if (sectionsWithContent.length === 0) {
    console.log('[OptService] no sections matched by LLM, sending full text to first section')
    const first = flat[0]
    if (first) {
      assigned.get(first.key)!.push(text)
      sectionsWithContent.push(first)
    }
  }

  const merged = new Map<string, string>()
  let done2 = 0
  const mergeLimit = pLimit(Math.max(1, concurrency))

  onProgress({ stage: 'optimizing', message: `第2轮：合并去重（${sectionsWithContent.length} 章节）…`, current: 0, total: sectionsWithContent.length })

  const mergeTasks = sectionsWithContent.map((f) =>
    mergeLimit(async () => {
      const fragments = assigned.get(f.key)!
      if (fragments.length === 1) {
        merged.set(f.key, fragments[0])
      } else {
        const system = `你是一位文档合并专家。以下是对同一个章节的多段文本片段，它们来自不同 OCR 扫描页。
请将它们合并为完整、连贯的章节内容。

核心规则——必须严格遵守：
1. 保留所有原文信息，不删减任何正文内容。你的任务是合并和排序，不是概括或精简。
2. 检测并合并重复段落（同一段落可能因为 OCR 跨页扫描出现两次，只保留一次）
3. 修正 OCR 错位导致的句子断裂、补连断句，将错位的行重新接回正确的上下文
4. 按自然叙述顺序排列：章节序言 → 正文 → 小结/习题
5. 输出纯文本，保留自然段落和换行，不添加任何解释、评价或格式标记`

        const user = `章节标题：${f.title}\n\n以下是来自不同 OCR 扫描页的文本片段：\n${fragments.map((t, i) => `===片段${i + 1}===\n${t}`).join('\n\n')}\n\n请合并输出该章节的完整内容，保留所有信息。`
        try {
          const { content } = await chat({ configId, system, messages: [{ role: 'user', content: user }], temperature: 0.1, max_tokens: 16384 })
          merged.set(f.key, content.trim())
        } catch {
          merged.set(f.key, fragments.join('\n\n'))
        }
      }
      done2++
      onProgress({ stage: 'optimizing', message: `第2轮 ${done2}/${sectionsWithContent.length}`, current: done2, total: sectionsWithContent.length })
    })
  )

  await Promise.allSettled(mergeTasks)

  return rebuildTree(toc, merged)
}

function rebuildTree(outline: TocEntry[], results: Map<string, string>): TocNodeInput[] {
  const nodes = outline.map((o) => {
    const key = titleToKey(o.title)
    const node: TocNodeInput = {
      title: o.title,
      level: o.level,
      content_text: results.get(key) || ''
    }
    if (o.children?.length) {
      node.children = rebuildTree(o.children, results)
    }
    return node
  })

  const unmatched = results.get(UNMATCHED_KEY)
  if (unmatched) {
    nodes.push({
      title: '未归类内容',
      level: 1,
      content_text: unmatched
    })
  }
  return nodes
}

async function processBlockWithRetry(
  block: string,
  prevBlock: string,
  nextBlock: string,
  tocJson: string,
  flat: FlatEntry[],
  configId: number | null,
  maxRetries: number
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>()

  const contextPart = (prevBlock ? `前面内容（仅供参考上下文，不需要归类）：\n${prevBlock.slice(-500)}\n\n` : '')
    + (nextBlock ? `后面内容（仅供参考上下文，不需要归类）：\n${nextBlock.slice(0, 500)}\n\n` : '')

  const system = `你是一位文档结构分析专家。用户会提供一个原始文本块和完整的章节目录结构（JSON 树，含 children 嵌套）。
请判断该文本块中的内容分别属于目录中的哪些章节（包括子章节），将内容拆分并归类。

核心规则：
1. 输出 JSON 对象，键必须与目录 JSON 中出现的章节标题一致，值为属于该标题的原文内容
2. 不要改写、不要总结、不要删减原文内容，只做拆分归类
3. OCR 噪声行（纯数字、连续符号、乱码字符串）直接丢弃
4. 同一个块可能涉及多个章节，每个标题对应其内容
5. 如果块中完全不含有任何有效章节内容，输出空对象 {}
6. 子章节标题也可以作为键
7. 如果块中内容使用了不同于目录标题的表述但明显指向同一章节，仍应归类到最匹配的章节
8. 提供了前后块作为上下文参考，帮助你判断当前块的内容归属，但不需要处理前后块的内容

输出示例：
{"第一章 引言":"操作系统的定义是……","1.1 背景":"在早期计算机系统中……","第二章 进程":"进程是……"}`

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const { content } = await chat({ configId, system, messages: [{ role: 'user', content: `完整目录结构：\n${tocJson}\n\n${contextPart}${attempt > 0 ? '上轮归类失败，请重试，确保键名与目录标题严格一致：\n' : ''}需要归类的文本块：\n${block}` }], temperature: 0.1, max_tokens: 8192 })
      const parsed = safeParseJson(content)
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        let matchedCount = 0
        for (const [title, chunkText] of Object.entries(parsed)) {
          if (typeof chunkText !== 'string' || !chunkText.trim()) continue
          const key = findAssignedKey(title, flat)
          if (key) {
            if (!result.has(key)) result.set(key, [])
            result.get(key)!.push(chunkText.trim())
            matchedCount++
          }
        }
        if (matchedCount > 0) return result
        if (attempt < maxRetries) {
          console.log(`[OptService] retry ${attempt + 1}: all titles unmatched, retrying block`)
        }
      }
    } catch (e: any) {
      const isRate = e?.status === 429 || (e?.message && e.message.includes('429'))
      if (isRate) {
        console.log(`[OptService] rate limited, skipping retries for this block`)
        break
      }
      console.error(`[OptService] block parse error, attempt ${attempt}:`, (e as Error).message)
    }
  }

  result.set(UNMATCHED_KEY, [block])
  console.log('[OptService] block unmatched after retries, adding to unmatched bucket')
  return result
}

interface FlatEntry { key: string; title: string }

function flattenToc(toc: TocEntry[]): FlatEntry[] {
  const seen = new Set<string>()
  const result: FlatEntry[] = []
  const walk = (nodes: TocEntry[]) => {
    for (const n of nodes) {
      const key = titleToKey(n.title)
      if (!seen.has(key)) {
        seen.add(key)
        result.push({ key, title: n.title })
      } else {
        console.log('[OptService] duplicate key skipped:', key)
      }
      if (n.children?.length) walk(n.children)
    }
  }
  walk(toc)
  return result
}

function titleToKey(title: string): string {
  return title.replace(/[\s．.·•●…\\／＼\-—]+/g, '').toLowerCase()
}

function findAssignedKey(title: string, flat: FlatEntry[]): string | null {
  const n = titleToKey(title)
  for (const f of flat) {
    if (titleToKey(f.title) === n) return f.key
  }
  let best: string | null = null
  let bestScore = 0
  for (const f of flat) {
    const fn = titleToKey(f.title)
    if (fn.includes(n) || n.includes(fn)) {
      const score = Math.min(n.length, fn.length) / Math.max(n.length, fn.length)
      if (score > bestScore) { bestScore = score; best = f.key }
    }
  }
  return best
}

function safeParseJson(raw: string): any {
  let t = raw.trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start >= 0 && end > start) t = t.slice(start, end + 1)
  let ob = (t.match(/\{/g) || []).length
  let cb = (t.match(/\}/g) || []).length
  while (cb < ob) { t += '}'; cb++ }
  try { return JSON.parse(t) } catch { return null }
}

function extractTocJson(raw: string): TocEntry[] {
  let t = raw.trim()
  const start = t.indexOf('[')
  const end = t.lastIndexOf(']')
  if (start >= 0 && end > start) t = t.slice(start, end + 1)
  else {
    const bs = t.indexOf('{'), be = t.lastIndexOf('}')
    if (bs >= 0 && be > bs) t = '[' + t.slice(bs, be + 1) + ']'
  }
  let ob = (t.match(/\[/g) || []).length
  let cb = (t.match(/\]/g) || []).length
  while (cb < ob) { t += ']'; cb++ }
  let ob2 = (t.match(/\{/g) || []).length
  let cb2 = (t.match(/\}/g) || []).length
  while (cb2 < ob2) { t += '}'; cb2++ }
  return JSON.parse(t)
}

function rawTextToFlatToc(text: string): TocEntry[] {
  const lines = text.split(/\r?\n/)
  const toc: TocEntry[] = []
  for (const raw of lines) {
    let line = raw.trim()
    if (!line || line.length < 2) continue
    line = line.replace(/[．…•·●]{3,}/g, '')
    line = line.replace(/[\\／＼]/g, '')
    line = line.replace(/[\s．•…·\\／＼]+\d{1,4}\s*$/g, '')
    line = line.replace(/[•·●]/g, '')
    line = line.replace(/[ｌＬ]/g, '1')
    line = line.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    line = line.replace(/—/g, '一')
    line = line.trim()
    if (line.length < 2 || line.length > 80) continue
    let level = 1
    if (/^(第[一二三四五六七八九十百千\d]+章|Chapter\s*\d+)/i.test(line)) level = 1
    else if (/^\d+\.\d+/.test(line)) level = 2
    else if (/^\d+\.\d+\.\d+/.test(line)) level = 3
    toc.push({ title: line, level })
  }
  return toc
}

export async function refineStructure(
  currentToc: TocEntry[],
  configId: number | null
): Promise<TocEntry[]> {
  const { content } = await chat({
    configId,
    messages: [
      { role: 'system', content: '你是一位文档结构优化专家。用户给出了一个当前目录结构，请补全缺失的层级、修正标题格式、整理嵌套关系。只输出优化后的 JSON 树，格式：[{"title":"...","level":1,"children":[...]}]' },
      { role: 'user', content: `当前目录结构：\n${JSON.stringify(currentToc, null, 2)}` }
    ],
    temperature: 0.1,
    max_tokens: 16384
  })
  try { return fixLevels(extractTocJson(content)) } catch { return currentToc }
}

function countLeafNodes(toc: TocEntry[]): number {
  let count = 0
  const walk = (nodes: TocEntry[]) => {
    for (const n of nodes) {
      if (!n.children?.length) count++
      else walk(n.children)
    }
  }
  walk(toc)
  return count || 1
}

function splitByChars(text: string, chunkSize: number): string[] {
  if (!text || chunkSize <= 0) return [text]
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push(text.slice(i, i + chunkSize))
  }
  return chunks
}
