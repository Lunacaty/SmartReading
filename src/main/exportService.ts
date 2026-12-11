import { app, BrowserWindow } from 'electron'
import { writeFile, mkdir, unlink } from 'fs/promises'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { getDb } from './db'
import { getToc, getBook } from './bookBuilder'

export function buildBookMarkdown(bookId: number, maxLevel?: number): string {
  const book = getBook(bookId)
  if (!book) throw new Error('书籍不存在')
  const tree = getToc(bookId)
  const lines: string[] = [`# ${book.title}`, '']
  const walk = (nodes: typeof tree, depth: number) => {
    for (const n of nodes) {
      if (maxLevel != null && n.level > maxLevel) continue
      lines.push(`${'#'.repeat(Math.min(6, depth + 1))} ${n.title}`)
      lines.push('')
      if (n.note_markdown) {
        lines.push(n.note_markdown)
        lines.push('')
      } else if (n.content_text) {
        lines.push('> （本章暂无笔记，以下为原文）')
        lines.push('')
        lines.push(n.content_text)
        lines.push('')
      }
      if (n.children?.length) walk(n.children, depth + 1)
    }
  }
  walk(tree, 1)
  return lines.join('\n')
}

export async function exportMarkdown(bookId: number, filePath: string, maxLevel?: number): Promise<void> {
  const md = buildBookMarkdown(bookId, maxLevel)
  await writeFile(filePath, md, 'utf8')
}

export function buildNotesOnlyMarkdown(bookId: number, maxLevel?: number): string {
  const book = getBook(bookId)
  if (!book) throw new Error('书籍不存在')
  const tree = getToc(bookId)
  const lines: string[] = [`# ${book.title} - 笔记`, '']
  const indexLines: string[] = []
  let hasAny = false
  const walk = (nodes: typeof tree, depth: number) => {
    for (const n of nodes) {
      if (maxLevel != null && n.level > maxLevel) continue
      if (n.note_markdown) {
        hasAny = true
        const anchor = n.title.replace(/\s/g, '-')
        indexLines.push(`${'  '.repeat(depth - 1)}- [${n.title}](#${anchor})`)
        lines.push(`${'#'.repeat(Math.min(6, depth + 1))} ${n.title}`)
        lines.push('')
        lines.push(n.note_markdown)
        lines.push('')
      }
      if (n.children?.length) walk(n.children, depth + 1)
    }
  }
  walk(tree, 1)
  if (!hasAny) {
    lines.push('（暂无笔记）')
  } else {
    lines.splice(1, 0, ...indexLines, '')
  }
  return lines.join('\n')
}

export async function exportNotesOnlyMarkdown(bookId: number, filePath: string): Promise<void> {
  const md = buildNotesOnlyMarkdown(bookId)
  await writeFile(filePath, md, 'utf8')
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function exportPdf(bookId: number, filePath: string, maxLevel?: number, type?: 'notes' | 'both'): Promise<void> {
  const md = type === 'notes' ? buildNotesOnlyMarkdown(bookId, maxLevel) : buildBookMarkdown(bookId, maxLevel)
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>export</title>
<style>
  body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; padding: 32px; line-height: 1.7; color: #222; }
  h1 { font-size: 22px; border-bottom: 2px solid #333; padding-bottom: 6px; }
  h2 { font-size: 18px; margin-top: 24px; }
  h3 { font-size: 16px; }
  pre { background: #f5f5f5; padding: 10px; border-radius: 4px; overflow: auto; }
  code { font-family: Consolas, monospace; }
  blockquote { border-left: 3px solid #ccc; color: #666; margin: 0; padding-left: 12px; }
  table { border-collapse: collapse; }
  th, td { border: 1px solid #ccc; padding: 4px 8px; }
</style>
</head>
<body>
<pre style="white-space: pre-wrap; font-family: inherit; background: none;">${escapeHtml(md)}</pre>
</body>
</html>`

  const win = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })
  const tempDir = join(app.getPath('temp'), 'deepread')
  await mkdir(tempDir, { recursive: true }).catch(() => {})
  const tempFile = join(tempDir, randomUUID() + '.html')
  await writeFile(tempFile, html, 'utf8')
  await win.loadFile(tempFile)
  const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
  win.destroy()
  await unlink(tempFile).catch(() => {})
  const dir = filePath.replace(/[/\\][^/\\]+$/, '')
  await mkdir(dir, { recursive: true }).catch(() => {})
  await writeFile(filePath, pdf)
}

export function exportPath(): string {
  return app.getPath('documents')
}
