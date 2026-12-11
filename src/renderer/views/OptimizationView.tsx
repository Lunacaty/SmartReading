import { useState, useRef } from 'react'
import type { ReactNode } from 'react'
import { Button, Card, Space, Input, Tree, Progress, Typography, App as AntdApp, Alert, Spin, Divider } from 'antd'
import {
  ArrowLeftOutlined,
  ThunderboltOutlined,
  ExperimentOutlined,
  PlusOutlined,
  DeleteOutlined,
  SaveOutlined,
  EditOutlined
} from '@ant-design/icons'
import type { TreeDataNode } from 'antd'
import { useSettingsStore } from '../store/useSettingsStore'
import { useBookStore } from '../store/useBookStore'
import type { TocNodeInput, OptimProgress } from '@shared/types'

interface Props {
  filePath: string
  onDone: () => void
  onCancel: () => void
}

interface EditTocNode {
  key: string
  title: string
  level: number
  children: EditTocNode[]
}

let keySeq = 0
const newKey = () => `ot${++keySeq}`

function toEditNodes(arr: any[]): EditTocNode[] {
  return arr.map((n) => ({
    key: newKey(),
    title: n.title || '',
    level: n.level || 1,
    children: n.children?.length ? toEditNodes(n.children) : []
  }))
}

function toTocInputs(nodes: EditTocNode[]): TocNodeInput[] {
  return nodes.map((n) => ({
    title: n.title,
    level: n.level,
    content_text: '',
    children: n.children.length ? toTocInputs(n.children) : undefined
  }))
}

function toTreeData(nodes: EditTocNode[]): TreeDataNode[] {
  return nodes.map((n) => ({ key: n.key, title: n.title, children: n.children.length ? toTreeData(n.children) : undefined }))
}

export default function OptimizationView({ filePath, onDone, onCancel }: Props) {
  const { resolveConfigId, concurrency } = useSettingsStore()
  const { loadBooks } = useBookStore()
  const { message } = AntdApp.useApp()
  const configId = resolveConfigId('optimize')

  const [stage, setStage] = useState<'toc' | 'optimizing' | 'done'>('toc')
  const [progress, setProgress] = useState<OptimProgress | null>(null)
  const [toc, setToc] = useState<EditTocNode[]>([])
  const [error, setError] = useState<string | null>(null)
  const [optimizedNodes, setOptimizedNodes] = useState<TocNodeInput[] | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState<string>('')
  const [tocText, setTocText] = useState('')
  const tocTextRef = useRef('')
  const [generatingToc, setGeneratingToc] = useState(false)
  const [tocVersion, setTocVersion] = useState(0)

  const generateTocFromPaste = async () => {
    const text = tocTextRef.current
    console.log('[OptView] generateTocFromPaste, text length:', text.length)
    if (!text.trim()) { message.warning('请粘贴目录文本'); return }
    setGeneratingToc(true)
    try {
      console.log('[OptView] calling generateToc with first 200 chars:', text.slice(0, 200))
      const res = await window.api.optimization.generateToc(text, configId)
      console.log('[OptView] generateToc result:', res)
      if (res.ok && res.toc?.length) {
        keySeq = 0
        const newNodes = toEditNodes(res.toc)
        console.log('[OptView] newNodes count:', newNodes.length)
        setToc(newNodes)
        setTocVersion((v) => v + 1)
        message.success(`已生成 ${res.toc.length} 个目录项`)
      } else {
        message.error(res.error ?? '目录生成失败，请检查模型配置或重试')
      }
    } catch (e) {
      console.error('[OptView] generateToc error:', e)
      message.error(`目录生成失败：${(e as Error).message}`)
    } finally {
      setGeneratingToc(false)
    }
  }

  const startOptimization = async () => {
    if (toc.length === 0) { message.warning('请先生成或手动创建目录'); return }
    setError(null)
    setStage('optimizing')
    const inputs = toTocInputs(toc)
    console.log('[OptView] startOptimization, toc inputs count:', inputs.length)
    console.log('[OptView] first node:', JSON.stringify(inputs[0]).slice(0, 300))
    const unsub = window.api.optimization.onProgress((p) => setProgress(p))
    try {
      const res = await window.api.optimization.optimize(filePath, inputs, configId, concurrency)
      if (res.ok && res.nodes) {
        setOptimizedNodes(res.nodes)
        setStage('done')
        message.success('结构优化完成')
      } else {
        setError(res.error ?? '优化失败')
        setStage('toc')
      }
    } catch (e) {
      setError((e as Error).message)
      setStage('toc')
    } finally {
      unsub()
    }
  }

  const saveBook = async () => {
    if (!optimizedNodes?.length) return
    const fileName = filePath.split(/[/\\]/).pop()?.replace(/\.[^.]+$/, '') ?? '书籍'
    try {
      const book = await useBookStore.getState().createManual(fileName, optimizedNodes)
      await loadBooks()
      await useBookStore.getState().openBook(book.id)
      message.success(`已创建《${book.title}》`)
      onDone()
    } catch (e) {
      message.error(`创建失败：${(e as Error).message}`)
    }
  }

  const deleteNode = (key: string) => {
    const remove = (list: EditTocNode[]): EditTocNode[] =>
      list.filter((n) => n.key !== key).map((n) => ({ ...n, children: remove(n.children) }))
    setToc(remove(toc))
  }

  const addChild = (key: string) => {
    const add = (list: EditTocNode[]): EditTocNode[] =>
      list.map((n) =>
        n.key === key ? { ...n, children: [...n.children, { key: newKey(), title: '新章节', level: n.level + 1, children: [] }] }
          : { ...n, children: add(n.children) }
      )
    setToc(add(toc))
  }

  const addRoot = () => setToc([...toc, { key: newKey(), title: '新章节', level: 1, children: [] }])

  const startEdit = (key: string) => {
    setSelectedKey(key)
    const node = findNode(toc, key)
    if (node) setEditingTitle(node.title)
  }

  const saveTitle = () => {
    if (!selectedKey) return
    const update = (list: EditTocNode[]): EditTocNode[] =>
      list.map((n) => n.key === selectedKey ? { ...n, title: editingTitle } : { ...n, children: update(n.children) })
    setToc(update(toc))
    setSelectedKey(null)
  }

  return (
    <div style={{ height: '100%', overflow: 'auto', padding: 24 }}>
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={onCancel}>放弃</Button>
        <h2 style={{ margin: 0 }}>结构优化</h2>
      </Space>

      <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
        文件：{filePath}
      </Typography.Paragraph>

      {error && <Alert type="error" message={error} style={{ marginBottom: 16 }} closable onClose={() => setError(null)} />}

      {stage === 'toc' && (
        <Card title="设定目录结构">
          <Typography.Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 12 }}>
            粘贴目录文本（如从 PDF 复制的章节列表，含 OCR 噪声也可），AI 将清理并生成结构化目录。
            也可不粘贴，直接手动创建目录树。
          </Typography.Paragraph>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <Input.TextArea
              value={tocText}
              onChange={(e) => { setTocText(e.target.value); tocTextRef.current = e.target.value }}
              placeholder={'第一章 引言\n  1.1 背景\n  1.2 目标\n第二章 方法\n  2.1 实验设计'}
              rows={5}
              style={{ flex: 1 }}
            />
            <Button icon={<ThunderboltOutlined />} loading={generatingToc} onClick={generateTocFromPaste} style={{ alignSelf: 'flex-end' }}>
              AI 生成目录
            </Button>
          </div>

          {toc.length > 0 && (
            <>
              <Divider style={{ margin: '8px 0' }} />
              <div key={tocVersion} style={{ maxHeight: 320, overflow: 'auto', marginBottom: 12 }}>
                <Tree
                  treeData={toTreeData(toc) as any}
                  showLine
                  defaultExpandAll
                  titleRender={(n) => {
                    const key = String(n.key)
                    if (key === selectedKey) {
                      return (
                        <Space size={4}>
                          <Input size="small" value={editingTitle} onChange={(e) => setEditingTitle(e.target.value)} onPressEnter={saveTitle} autoFocus style={{ width: 200 }} />
                          <Button size="small" type="text" onClick={saveTitle}>保存</Button>
                        </Space>
                      )
                    }
                    return (
                      <Space size={2}>
                        <span>{n.title}</span>
                        <Button size="small" type="text" icon={<EditOutlined />} onClick={() => startEdit(key)} />
                        <Button size="small" type="text" icon={<PlusOutlined />} onClick={() => addChild(key)} />
                        <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => deleteNode(key)} />
                      </Space>
                    )
                  }}
                />
              </div>
            </>
          )}
          <Button icon={<PlusOutlined />} onClick={addRoot} style={{ marginBottom: 16 }}>手动添加根章节</Button>

          <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
            确认目录无误后，点击下方按钮，AI 将对每个章节的内容进行清理（去除 OCR 乱码、修正格式）。
          </Typography.Paragraph>
          <div style={{ marginBottom: 12, padding: '8px 12px', background: '#f5f5f5', borderRadius: 6, fontSize: 12 }}>
            叶子节点数：{countOptLeaves(toc)} · 导入文件后将自动按此数量等分文本块
          </div>
          <Button type="primary" icon={<ExperimentOutlined />} onClick={startOptimization} block>
            开始内容优化
          </Button>
        </Card>
      )}

      {stage === 'optimizing' && (
        <Card>
          <Space direction="vertical" style={{ width: '100%' }}>
            <Spin />
            <span>{progress?.message || '正在优化内容…'}</span>
            {progress?.total != null && (
              <Progress percent={progress.total > 0 ? Math.round(((progress.current || 0) / progress.total) * 100) : 0} />
            )}
          </Space>
        </Card>
      )}

      {stage === 'done' && optimizedNodes && (
        <>
          <Card title="优化完成" style={{ marginBottom: 16 }}>
            <Typography.Paragraph>共优化 {optimizedNodes.length} 个章节。</Typography.Paragraph>
            <Button type="primary" icon={<SaveOutlined />} onClick={saveBook} block>保存并创建书籍</Button>
          </Card>
          <Card title="章节列表" size="small">
            {renderNodeList(optimizedNodes)}
          </Card>
        </>
      )}
    </div>
  )
}

function findNode(nodes: EditTocNode[], key: string): EditTocNode | null {
  for (const n of nodes) {
    if (n.key === key) return n
    const found = findNode(n.children, key)
    if (found) return found
  }
  return null
}

function countOptLeaves(nodes: EditTocNode[]): number {
  let count = 0
  const walk = (list: EditTocNode[]) => {
    for (const n of list) {
      if (!n.children?.length) count++
      else walk(n.children)
    }
  }
  walk(nodes)
  return count || 1
}

function renderNodeList(nodes: TocNodeInput[], depth = 0): ReactNode[] {
  const result: React.ReactNode[] = []
  for (const n of nodes) {
    result.push(
      <div key={n.title + depth} style={{ padding: `${4 + depth * 2}px 0`, paddingLeft: 12 + depth * 16, borderBottom: '1px solid #eee' }}>
        <strong style={{ fontSize: 14 - depth * 1 }}>{n.title}</strong>
        <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ fontSize: 12, color: '#666', margin: 0 }}>
          {n.content_text?.slice(0, 200) || '（无内容）'}
        </Typography.Paragraph>
      </div>
    )
    if (n.children?.length) {
      result.push(...renderNodeList(n.children, depth + 1))
    }
  }
  return result
}
