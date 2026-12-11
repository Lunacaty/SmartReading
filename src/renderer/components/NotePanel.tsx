import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import { Button, Space, Segmented, Tooltip, Spin, Tag, App as AntdApp, Drawer, List, Typography, theme, Switch } from 'antd'
import {
  ThunderboltOutlined,
  EditOutlined,
  EyeOutlined,
  FileTextOutlined,
  SaveOutlined,
  CloseOutlined,
  HistoryOutlined,
  UpOutlined,
  DownOutlined
} from '@ant-design/icons'
import 'katex/dist/katex.min.css'
import 'highlight.js/styles/github.css'
import { useBookStore } from '../store/useBookStore'
import { useNoteStore } from '../store/useNoteStore'
import { useSettingsStore } from '../store/useSettingsStore'
import EmptyState from './EmptyState'
import type { TocNode } from '@shared/types'

type View = 'note' | 'source' | 'edit'

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildHighlighted(text: string, query: string, useRegex: boolean, caseSensitive: boolean): { html: string; count: number } {
  if (!query) return { html: escapeHtml(text), count: 0 }
  try {
    const flags = (caseSensitive ? 'g' : 'gi') + (useRegex ? '' : '')
    const pattern = useRegex ? new RegExp(query, flags) : new RegExp(escapeRegex(query), flags)
    let count = 0
    const html = escapeHtml(text).replace(pattern, (match) => {
      count++
      return `<mark class="search-hit">${match}</mark>`
    })
    return { html, count }
  } catch {
    return { html: escapeHtml(text), count: 0 }
  }
}

export default function NotePanel() {
  const { toc, selectedNodeId, updateNode } = useBookStore()
  const { generateStream, saveNote, loadVersions, restoreVersion, versions } = useNoteStore()
  const defaultConfigId = useSettingsStore((s) => s.defaultConfigId)
  const streamingNodeId = useNoteStore((s) => s.streamingNodeId)
  const streamingNoteText = useNoteStore((s) => s.streamingNoteText)
  const { token } = theme.useToken()
  const { message } = AntdApp.useApp()

  const node = useMemo(() => (selectedNodeId ? findNode(toc, selectedNodeId) : null), [toc, selectedNodeId])
  const [view, setView] = useState<View>('note')
  const [draft, setDraft] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dirty, setDirty] = useState(false)

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchCase, setSearchCase] = useState(false)
  const [searchRegex, setSearchRegex] = useState(false)
  const [activeMatch, setActiveMatch] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const isStreamingThis = streamingNodeId === (node?.id ?? null)

  useEffect(() => {
    setDirty(false)
    if (isStreamingThis) setView('note')
  }, [selectedNodeId])

  useEffect(() => {
    if (view === 'edit') setDraft(node?.note_markdown ?? '')
  }, [view, node])

  const openSearch = useCallback(() => {
    setSearchOpen(true)
    setActiveMatch(0)
    setTimeout(() => inputRef.current?.focus(), 0)
  }, [])

  const closeSearch = useCallback(() => {
    setSearchOpen(false)
    setSearchQuery('')
    setActiveMatch(0)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault()
        openSearch()
      }
      if (e.key === 'Escape' && searchOpen) {
        e.preventDefault()
        closeSearch()
      }
      if (e.key === 'Enter' && searchOpen && searchQuery) {
        e.preventDefault()
        const { count } = buildHighlighted(getSearchText(), searchQuery, searchRegex, searchCase)
        if (count > 0) setActiveMatch((p) => (p + 1) % count)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen, searchQuery, searchRegex, searchCase, openSearch, closeSearch, node])

  const getSearchText = (): string => {
    if (view === 'note') return node?.note_markdown || ''
    if (view === 'source') return node?.content_text || ''
    return ''
  }

  const getDisplayText = (): string => {
    if (isStreamingThis && view === 'note') return streamingNoteText
    if (view === 'note') return node?.note_markdown || ''
    if (view === 'source') return node?.content_text || ''
    return ''
  }

  const { html: highlightedHtml, count: matchCount } = useMemo(() => {
    if (!searchOpen || !searchQuery) return { html: null, count: 0 }
    return buildHighlighted(getSearchText(), searchQuery, searchRegex, searchCase)
  }, [searchOpen, searchQuery, searchRegex, searchCase, view, node])

  useEffect(() => {
    if (!highlightedHtml || matchCount === 0) return
    const timer = setTimeout(() => {
      if (!contentRef.current) return
      const marks = contentRef.current.querySelectorAll('mark.search-hit')
      marks.forEach((m) => m.classList.remove('active'))
      if (activeMatch < marks.length) {
        marks[activeMatch].classList.add('active')
        marks[activeMatch].scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    }, 10)
    return () => clearTimeout(timer)
  }, [activeMatch, highlightedHtml, matchCount])

  if (!node) return <EmptyState description="请选择左侧章节查看笔记" image="simple" />

  const generating = useNoteStore.getState().generatingNodeIds.has(node.id) || node.note_status === 'generating'

  const generate = async () => {
    try {
      await generateStream(node.id, defaultConfigId)
      await useBookStore.getState().refreshToc()
      message.success('笔记已生成')
    } catch (e) {
      message.error(`生成失败：${(e as Error).message}`)
    }
  }

  const save = async () => {
    await saveNote(node.id, draft)
    await useBookStore.getState().refreshToc()
    setView('note')
    setDirty(false)
    message.success('已保存')
  }

  const openHistory = async () => {
    await loadVersions(node.id)
    setDrawerOpen(true)
  }

  const displayText = getDisplayText()

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '8px 16px', borderBottom: `1px solid ${token.colorBorderSecondary}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Space>
          <span style={{ fontWeight: 600, fontSize: 15 }}>{node.title}</span>
          {node.note_status === 'done' && <Tag color="success">已生成</Tag>}
          {node.note_status === 'failed' && <Tag color="error">失败</Tag>}
          {generating && <Tag color="processing">生成中</Tag>}
        </Space>
        <Space size={6}>
          <Segmented
            size="small"
            value={view}
            onChange={(v) => setView(v as View)}
            options={[
              { label: '笔记', value: 'note', icon: <FileTextOutlined /> },
              { label: '原文', value: 'source', icon: <EyeOutlined /> },
              { label: '编辑', value: 'edit', icon: <EditOutlined /> }
            ]}
          />
          <Tooltip title="生成/重新生成笔记">
            <Button size="small" icon={<ThunderboltOutlined />} loading={generating || isStreamingThis} onClick={generate}>生成</Button>
          </Tooltip>
          <Tooltip title="历史版本">
            <Button size="small" icon={<HistoryOutlined />} onClick={openHistory} />
          </Tooltip>
        </Space>
      </div>

      {searchOpen && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: `1px solid ${token.colorBorderSecondary}`, background: token.colorFillQuaternary }}>
          <input
            ref={inputRef}
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setActiveMatch(0) }}
            placeholder="搜索关键字（支持正则）…"
            style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 14, color: token.colorText }}
          />
          <span style={{ fontSize: 12, whiteSpace: 'nowrap', minWidth: 50, textAlign: 'right', color: token.colorTextSecondary }}>
            {searchQuery ? `${matchCount > 0 ? activeMatch + 1 : 0}/${matchCount}` : ''}
          </span>
          <Tooltip title="上一个 (Shift+Enter)">
            <Button size="small" icon={<UpOutlined />} disabled={matchCount === 0} onClick={() => setActiveMatch((p) => (p - 1 + matchCount) % matchCount)} />
          </Tooltip>
          <Tooltip title="下一个 (Enter)">
            <Button size="small" icon={<DownOutlined />} disabled={matchCount === 0} onClick={() => setActiveMatch((p) => (p + 1) % matchCount)} />
          </Tooltip>
          <Tooltip title="区分大小写">
            <Switch size="small" checked={searchCase} onChange={setSearchCase} />
          </Tooltip>
          <span style={{ fontSize: 11, color: token.colorTextSecondary }}>Aa</span>
          <Tooltip title="正则表达式">
            <Switch size="small" checked={searchRegex} onChange={setSearchRegex} />
          </Tooltip>
          <span style={{ fontSize: 11, color: token.colorTextSecondary }}>.*</span>
          <Button size="small" icon={<CloseOutlined />} type="text" onClick={closeSearch} />
        </div>
      )}

      <div ref={contentRef} style={{ flex: 1, overflow: 'auto' }}>
        {view === 'note' && (
          isStreamingThis ? (
            streamingNoteText ? (
              <div className="markdown-body">
                <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex, rehypeHighlight]}>
                  {streamingNoteText}
                </ReactMarkdown>
                <span className="typing-cursor" />
              </div>
            ) : (
              <div className="empty-wrap"><Spin tip="正在生成笔记…" /></div>
            )
          ) : generating && !node.note_markdown ? (
            <div className="empty-wrap"><Spin tip="正在生成笔记…" /></div>
          ) : highlightedHtml != null ? (
            <div className="markdown-body" dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
          ) : node.note_markdown ? (
            <div className="markdown-body">
              <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex, rehypeHighlight]}>
                {node.note_markdown}
              </ReactMarkdown>
            </div>
          ) : (
            <EmptyState description="本章暂无笔记，点击「生成」按钮创建" image="simple" />
          )
        )}

        {view === 'source' && (
          highlightedHtml != null ? (
            <div className="markdown-body" dangerouslySetInnerHTML={{ __html: highlightedHtml }} style={{ whiteSpace: 'pre-wrap' }} />
          ) : node.content_text ? (
            <div className="markdown-body" style={{ whiteSpace: 'pre-wrap' }}>
              {node.content_text}
            </div>
          ) : (
            <EmptyState description="本章无原文内容" image="simple" />
          )
        )}

        {view === 'edit' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '12px 16px' }}>
            <textarea
              value={draft}
              onChange={(e) => { setDraft(e.target.value); setDirty(true) }}
              style={{ flex: 1, width: '100%', resize: 'none', border: `1px solid ${token.colorBorder}`, borderRadius: 6, padding: 12, fontFamily: 'Consolas, monospace', fontSize: 14, lineHeight: 1.7, background: token.colorBgContainer, color: token.colorText }}
              placeholder="编辑笔记 Markdown…"
            />
            <Space style={{ marginTop: 8, justifyContent: 'flex-end', width: '100%' }}>
              <span style={{ color: dirty ? '#fa8c16' : token.colorTextTertiary, marginRight: 'auto', fontSize: 12 }}>
                {dirty ? '未保存' : `${draft.length} 字`}
              </span>
              <Button icon={<CloseOutlined />} onClick={() => { setView('note'); setDirty(false) }}>取消</Button>
              <Button type="primary" icon={<SaveOutlined />} onClick={save} disabled={!dirty}>保存</Button>
            </Space>
          </div>
        )}
      </div>

      <Drawer title="笔记历史版本" open={drawerOpen} onClose={() => setDrawerOpen(false)} width={520}>
        <List
          dataSource={versions}
          locale={{ emptyText: '暂无历史版本' }}
          renderItem={(v, idx) => (
            <List.Item
              actions={[
                <Button
                  size="small"
                  key="restore"
                  onClick={async () => {
                    await restoreVersion(v.id)
                    await useBookStore.getState().refreshToc()
                    setDrawerOpen(false)
                    message.success('已恢复')
                  }}
                >
                  恢复
                </Button>
              ]}
            >
              <List.Item.Meta
                title={`版本 ${versions.length - idx}`}
                description={<Typography.Paragraph ellipsis={{ rows: 3 }} style={{ whiteSpace: 'pre-wrap' }}>{v.markdown}</Typography.Paragraph>}
              />
              <span style={{ color: token.colorTextTertiary, fontSize: 12 }}>{new Date(v.created_at).toLocaleString()}</span>
            </List.Item>
          )}
        />
      </Drawer>
    </div>
  )
}

function findNode(nodes: TocNode[], id: number): TocNode | null {
  for (const n of nodes) {
    if (n.id === id) return n
    if (n.children?.length) {
      const r = findNode(n.children as TocNode[], id)
      if (r) return r
    }
  }
  return null
}
