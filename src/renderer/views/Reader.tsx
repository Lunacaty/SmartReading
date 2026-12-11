import { useEffect, useState, useCallback } from 'react'
import { Button, Space, Tooltip, Modal, Input, InputNumber, App as AntdApp, Tag, Progress, theme, Select, Radio, Divider } from 'antd'
import {
  ArrowLeftOutlined,
  ExportOutlined,
  CloudOutlined,
  ExperimentOutlined,
  BulbOutlined,
  EditOutlined
} from '@ant-design/icons'
import ResizableLayout from '../components/ResizableLayout'
import BookTree from '../components/BookTree'
import NotePanel from '../components/NotePanel'
import AIChat from '../components/AIChat'
import QuizModal from '../components/QuizModal'
import EmptyState from '../components/EmptyState'
import { useBookStore } from '../store/useBookStore'
import { useNoteStore } from '../store/useNoteStore'
import { useSettingsStore } from '../store/useSettingsStore'
import { useChatStore } from '../store/useChatStore'
import type { TocNode } from '@shared/types'

interface Props {
  onBack: () => void
}

export default function Reader({ onBack }: Props) {
  const { currentBook, toc, selectedNodeId, exportMarkdown, exportPdf, exportNotes, updateNode, updateBook } = useBookStore()
  const { startBatch, generateStream, batchRunning, progress } = useNoteStore()
  const defaultConfigId = useSettingsStore((s) => s.defaultConfigId)
  const concurrency = useSettingsStore((s) => s.concurrency)
  const useRag = useChatStore((s) => s.useRag)
  const setUseRag = useChatStore((s) => s.setUseRag)
  const { message } = AntdApp.useApp()
  const { token } = theme.useToken()
  const [quizOpen, setQuizOpen] = useState(false)
  const [renameNode, setRenameNode] = useState<TocNode | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [buildingEmb, setBuildingEmb] = useState(false)
  const [ragReady, setRagReady] = useState(false)
  const [renameBookOpen, setRenameBookOpen] = useState(false)
  const [renameBookVal, setRenameBookVal] = useState('')
  const [noteMaxLevel, setNoteMaxLevel] = useState(0)
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [exportType, setExportType] = useState<'raw' | 'both' | 'notes'>('notes')
  const [exportFormat, setExportFormat] = useState<'md' | 'pdf'>('md')

  useEffect(() => {
    if (!currentBook) onBack()
  }, [currentBook, onBack])

  useEffect(() => {
    if (currentBook) {
      window.api.rag.status(currentBook.id).then((s) => setRagReady(s.done > 0))
    }
  }, [currentBook?.id])

  if (!currentBook) return <EmptyState description="未打开书籍" image="simple" />

  const flattenIds = (nodes: TocNode[]): number[] => nodes.flatMap((n) => [n.id, ...(n.children?.length ? flattenIds(n.children as TocNode[]) : [])])

  const findTocNode = (nodes: TocNode[], id: number): TocNode | null => {
    for (const n of nodes) {
      if (n.id === id) return n
      if (n.children?.length) { const r = findTocNode(n.children as TocNode[], id); if (r) return r }
    }
    return null
  }

  const collapseToc = (nodes: TocNode[], maxLevel: number): { ids: number[]; overrides: Record<number, string> } => {
    if (maxLevel <= 0) return { ids: flattenIds(nodes), overrides: {} }

    let minLevel = Infinity
    const findMin = (list: TocNode[]) => {
      for (const n of list) { if (n.level < minLevel) minLevel = n.level; if (n.children?.length) findMin(n.children as TocNode[]) }
    }
    findMin(nodes)
    const offset = minLevel === Infinity ? 0 : minLevel - 1

    const ids: number[] = []
    const overrides: Record<number, string> = {}
    const walk = (list: TocNode[]) => {
      for (const n of list) {
        const effLevel = n.level - offset
        if (effLevel <= maxLevel) {
          ids.push(n.id)
          overrides[n.id] = collectAll(n)
        }
        if (n.children?.length) walk(n.children as TocNode[])
      }
    }
    walk(nodes)
    return { ids, overrides }
  }

  const collectAll = (node: TocNode): string => {
    const parts: string[] = []
    if (node.content_text) parts.push(node.content_text)
    if (node.children?.length) {
      for (const c of node.children as TocNode[]) {
        parts.push(collectAll(c))
      }
    }
    return parts.join('\n\n')
  }

  const generateAll = async () => {
    const { ids, overrides } = collapseToc(toc, noteMaxLevel)
    const filtered = ids.filter((id) => {
      const n = findTocNode(toc, id)
      return n && n.note_status !== 'done'
    })
    if (!filtered.length) { message.info('所有章节已生成笔记'); return }
    message.loading({ content: `正在为 ${filtered.length} 个章节生成笔记（并发：${concurrency}${noteMaxLevel > 0 ? '，折叠至 ' + noteMaxLevel + ' 级' : ''}）…`, key: 'batch', duration: 0 })
    try {
      await startBatch(filtered, defaultConfigId, concurrency, noteMaxLevel > 0 ? overrides : undefined)
      await useBookStore.getState().refreshToc()
      message.success({ content: `${filtered.length} 个章节笔记已全部生成`, key: 'batch' })
    } catch (e) {
      message.error({ content: `生成出错：${(e as Error).message}`, key: 'batch' })
    }
  }

  const regenerateAll = async () => {
    const { ids, overrides } = collapseToc(toc, noteMaxLevel)
    if (!ids.length) return
    message.loading({ content: `正在为全部 ${ids.length} 个章节重新生成笔记（并发：${concurrency}${noteMaxLevel > 0 ? '，折叠至 ' + noteMaxLevel + ' 级' : ''}）…`, key: 'batch', duration: 0 })
    try {
      await startBatch(ids, defaultConfigId, concurrency, noteMaxLevel > 0 ? overrides : undefined)
      await useBookStore.getState().refreshToc()
      message.success({ content: `全部 ${ids.length} 个章节笔记已重新生成`, key: 'batch' })
    } catch (e) {
      message.error({ content: `生成出错：${(e as Error).message}`, key: 'batch' })
    }
  }

  const generateNode = async (nodeId: number) => {
    try {
      await generateStream(nodeId, defaultConfigId)
      await useBookStore.getState().refreshToc()
    } catch {}
  }

  const doExport = async () => {
    const lv = noteMaxLevel || undefined
    let p: string | null = null
    try {
      if (exportType === 'raw') {
        p = await exportMarkdown(lv)
      } else if (exportType === 'notes') {
        if (exportFormat === 'md') p = await exportNotes(lv)
        else p = await exportPdf(lv, 'notes')
      } else {
        if (exportFormat === 'md') p = await exportMarkdown(lv)
        else p = await exportPdf(lv, 'both')
      }
      if (p) message.success(`已导出：${p}`)
      setExportModalOpen(false)
    } catch (e) {
      message.error(`导出失败：${(e as Error).message}`)
    }
  }

  const buildEmbeddings = async () => {
    setBuildingEmb(true)
    try {
      const res = await window.api.rag.buildEmbeddings(currentBook.id, defaultConfigId)
      setRagReady(true)
      message.success(`嵌入向量已构建（${res.done}/${res.total}）`)
    } catch (e) {
      message.error(`构建失败：${(e as Error).message}`)
    } finally {
      setBuildingEmb(false)
    }
  }

  const confirmRename = async () => {
    if (renameNode && renameVal.trim()) {
      await updateNode(renameNode.id, { title: renameVal.trim() })
    }
    setRenameNode(null)
  }

  const openRenameBook = () => {
    setRenameBookVal(currentBook.title)
    setRenameBookOpen(true)
  }

  const confirmRenameBook = async () => {
    if (renameBookVal.trim()) {
      await updateBook(currentBook.id, { title: renameBookVal.trim() })
    }
    setRenameBookOpen(false)
  }

  const fixLevels = async () => {
    try {
      await window.api.book.fixLevels(currentBook.id)
      await useBookStore.getState().refreshToc()
      message.success('目录层级已修正')
    } catch (e) {
      message.error(`修正失败：${(e as Error).message}`)
    }
  }

  const doneCount = Object.values(progress).filter((p) => p.status === 'done').length
  const totalCount = flattenIds(toc).length
  const showBatchProgress = batchRunning && totalCount > 1

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '6px 12px', borderBottom: `1px solid ${token.colorBorderSecondary}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: token.colorBgContainer }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} type="text" onClick={onBack}>书库</Button>
          <span style={{ fontWeight: 600 }}>{currentBook.title}</span>
          <Button size="small" type="text" icon={<EditOutlined />} onClick={openRenameBook} style={{ marginLeft: -4 }} />
          {showBatchProgress && <Tag color="processing">批量生成 {doneCount}/{totalCount}</Tag>}
        </Space>
        <Space size={6}>
          <Tooltip title="构建跨章节检索向量（开启 RAG 后生效）">
            <Button size="small" icon={<CloudOutlined />} loading={buildingEmb} onClick={buildEmbeddings}>
              构建检索
            </Button>
          </Tooltip>
          <Tooltip title={ragReady ? '跨章节检索已就绪，可在此切换' : '请先构建检索向量'}>
            <Button
              size="small"
              icon={<BulbOutlined />}
              type={useRag ? 'primary' : 'default'}
              disabled={!ragReady}
              onClick={() => setUseRag(!useRag)}
            >
              跨章节 {useRag ? '开' : '关'}
            </Button>
          </Tooltip>
          <Tooltip title="笔记生成最高层级（0=全部，1=只生成一级章节目录笔记，2=到二级）">
          <Select
            value={noteMaxLevel}
            onChange={setNoteMaxLevel}
            style={{ width: 70 }}
            options={[
              { value: 0, label: '全部' },
              { value: 1, label: '1 级' },
              { value: 2, label: '2 级' },
              { value: 3, label: '3 级' },
              { value: 4, label: '4 级' },
              { value: 5, label: '5 级' }
            ]}
          />
          </Tooltip>
          <Tooltip title="生成本章试题">
            <Button size="small" icon={<ExperimentOutlined />} disabled={!selectedNodeId} onClick={() => setQuizOpen(true)}>练习</Button>
          </Tooltip>
          <Tooltip title="导出">
            <Button size="small" icon={<ExportOutlined />} onClick={() => setExportModalOpen(true)}>导出</Button>
          </Tooltip>
        </Space>
      </div>

      {showBatchProgress && (
        <Progress percent={Math.round((doneCount / totalCount) * 100)} showInfo={false} size="small" style={{ padding: '0 12px' }} />
      )}

      <div style={{ flex: 1, minHeight: 0 }}>
        <ResizableLayout
          tree={<BookTree onGenerateNode={generateNode} onGenerateAll={generateAll} onRegenerateAll={regenerateAll} onFixLevels={fixLevels} onQuiz={() => setQuizOpen(true)} onRename={(n) => { setRenameNode(n); setRenameVal(n.title) }} />}
          note={<NotePanel />}
          chat={<AIChat />}
        />
      </div>

      <QuizModal open={quizOpen} onClose={() => setQuizOpen(false)} nodeId={selectedNodeId} />

      <Modal
        title="重命名章节"
        open={!!renameNode}
        onOk={confirmRename}
        onCancel={() => setRenameNode(null)}
        okText="保存"
      >
        <Input value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onPressEnter={confirmRename} autoFocus />
      </Modal>

      <Modal
        title="修改书名"
        open={renameBookOpen}
        onOk={confirmRenameBook}
        onCancel={() => setRenameBookOpen(false)}
        okText="保存"
      >
        <Input value={renameBookVal} onChange={(e) => setRenameBookVal(e.target.value)} onPressEnter={confirmRenameBook} autoFocus />
      </Modal>

      <Modal
        title="导出"
        open={exportModalOpen}
        onCancel={() => setExportModalOpen(false)}
        footer={[
          <Button key="cancel" onClick={() => setExportModalOpen(false)}>取消</Button>,
          <Button key="export" type="primary" icon={<ExportOutlined />} onClick={doExport}>导出</Button>
        ]}
      >
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 500, marginBottom: 8 }}>导出内容</div>
          <Radio.Group value={exportType} onChange={(e) => setExportType(e.target.value)}>
            <Space direction="vertical">
              <Radio value="raw">仅原文（Markdown）</Radio>
              <Radio value="notes">仅笔记</Radio>
              <Radio value="both">原文 + 笔记</Radio>
            </Space>
          </Radio.Group>
        </div>
        <Divider style={{ margin: '12px 0' }} />
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 500, marginBottom: 8 }}>文件格式{exportType === 'raw' ? '（仅支持 Markdown）' : ''}</div>
          <Radio.Group value={exportFormat} onChange={(e) => setExportFormat(e.target.value)} disabled={exportType === 'raw'}>
            <Radio value="md">Markdown</Radio>
            <Radio value="pdf">PDF</Radio>
          </Radio.Group>
        </div>
        <Divider style={{ margin: '12px 0' }} />
        <div>
          <div style={{ fontWeight: 500, marginBottom: 8 }}>最高导出层级（0=全部，数字越大越详细）</div>
          <InputNumber
            value={noteMaxLevel}
            onChange={(v) => setNoteMaxLevel(v ?? 0)}
            min={0}
            style={{ width: '100%' }}
            placeholder="0 表示全部层级"
          />
        </div>
      </Modal>
    </div>
  )
}
