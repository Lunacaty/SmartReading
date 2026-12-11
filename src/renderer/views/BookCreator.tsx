import { useState, useMemo, useRef } from 'react'
import { Tree, Button, Space, Input, Typography, App as AntdApp, Card, Divider, Tooltip, Modal } from 'antd'
import type { TreeDataNode } from 'antd'
import {
  PlusOutlined,
  ArrowRightOutlined,
  ArrowDownOutlined,
  DeleteOutlined,
  SaveOutlined,
  ImportOutlined,
  ArrowLeftOutlined,
  ThunderboltOutlined
} from '@ant-design/icons'
import { useBookStore } from '../store/useBookStore'
import { useSettingsStore } from '../store/useSettingsStore'
import EmptyState from '../components/EmptyState'
import type { TocNodeInput } from '@shared/types'

interface EditNode {
  key: string
  title: string
  level: number
  content: string
  children: EditNode[]
}

let keySeq = 0
const newKey = () => `n${++keySeq}`

function createNode(level: number, title = '新章节'): EditNode {
  return { key: newKey(), title, level, content: '', children: [] }
}

function toInput(nodes: EditNode[]): TocNodeInput[] {
  return nodes.map((n) => ({ title: n.title, level: n.level, content_text: n.content, children: toInput(n.children) }))
}

function toTreeData(nodes: EditNode[]): TreeDataNode[] {
  return nodes.map((n) => ({ key: n.key, title: n.title, children: n.children.length ? toTreeData(n.children) : undefined }))
}

function findAndMut(nodes: EditNode[], key: string, fn: (n: EditNode, parent: EditNode[] | null) => void): boolean {
  for (const n of nodes) {
    if (n.key === key) { fn(n, null); return true }
    if (n.children.length) { if (findAndMut(n.children, key, (nn, p) => fn(nn, p ?? n.children))) return true }
  }
  return false
}

function findNode(nodes: EditNode[], key: string): EditNode | null {
  for (const n of nodes) {
    if (n.key === key) return n
    const c = findNode(n.children, key)
    if (c) return c
  }
  return null
}

function removeNode(nodes: EditNode[], key: string): boolean {
  const idx = nodes.findIndex((n) => n.key === key)
  if (idx >= 0) { nodes.splice(idx, 1); return true }
  for (const n of nodes) if (removeNode(n.children, key)) return true
  return false
}

function countWords(s: string): number {
  if (!s) return 0
  const cjk = (s.match(/[\u4e00-\u9fa5]/g) || []).length
  const en = (s.replace(/[\u4e00-\u9fa5]/g, ' ').trim().match(/\S+/g) || []).length
  return cjk + en
}

function tocApiToEdits(arr: any[]): EditNode[] {
  return arr.map((n: any) => ({
    key: newKey(),
    title: n.title || '',
    level: n.level || 1,
    content: '',
    children: n.children?.length ? tocApiToEdits(n.children) : []
  }))
}

interface Props {
  onDone: () => void
  onCancel: () => void
}

export default function BookCreator({ onDone, onCancel }: Props) {
  const { createManual } = useBookStore()
  const resolveConfigId = useSettingsStore((s) => s.resolveConfigId)
  const { message } = AntdApp.useApp()
  const [title, setTitle] = useState('')
  const [nodes, setNodes] = useState<EditNode[]>([createNode(1, '第一章')])
  const [selectedKey, setSelectedKey] = useState<string | null>(nodes[0]?.key ?? null)
  const [expandedKeys, setExpandedKeys] = useState<string[]>(nodes.map((n) => n.key))
  const fileRef = useRef<HTMLInputElement>(null)

  const [tocModalOpen, setTocModalOpen] = useState(false)
  const [tocText, setTocText] = useState('')
  const tocTextRef = useRef('')
  const [generatingToc, setGeneratingToc] = useState(false)

  const selected = selectedKey ? findNode(nodes, selectedKey) : null

  const update = (fn: (draft: EditNode[]) => void) => {
    setNodes((prev) => {
      const draft = structuredClone(prev) as EditNode[]
      fn(draft)
      return draft
    })
  }

  const addChild = () => {
    if (!selected) return
    update((draft) => {
      const node = findNode(draft, selected.key)!
      const child = createNode(node.level + 1)
      node.children.push(child)
      setExpandedKeys((k) => [...k, child.key])
      setSelectedKey(child.key)
    })
  }

  const addSibling = () => {
    if (!selected) return
    update((draft) => {
      const insertInto = (list: EditNode[], parent: EditNode | null): boolean => {
        const idx = list.findIndex((n) => n.key === selected.key)
        if (idx >= 0) {
          const sib = createNode(selected.level)
          list.splice(idx + 1, 0, sib)
          setSelectedKey(sib.key)
          return true
        }
        for (const n of list) if (n.children.length && insertInto(n.children, n)) return true
        return false
      }
      insertInto(draft, null)
    })
  }

  const addRoot = () => {
    update((draft) => {
      const r = createNode(1)
      draft.push(r)
      setSelectedKey(r.key)
    })
  }

  const del = () => {
    if (!selected) return
    update((draft) => { removeNode(draft, selected.key) })
    setSelectedKey(null)
  }

  const setTitleOf = (key: string, t: string) => {
    update((draft) => { findAndMut(draft, key, (n) => { n.title = t }) })
  }

  const setContent = (content: string) => {
    if (!selected) return
    update((draft) => { const n = findNode(draft, selected.key); if (n) n.content = content })
  }

  const onDrop = (info: { dragNode: TreeDataNode; node: TreeDataNode; dropPosition: number; dropToGap: boolean }) => {
    const dragKey = String(info.dragNode.key)
    update((draft) => {
      const drag = findNode(draft, dragKey)
      if (!drag) return
      removeNode(draft, dragKey)
      const targetKey = String(info.node.key)
      if (info.dropToGap) {
        const insertInto = (list: EditNode[]): boolean => {
          const idx = list.findIndex((n) => n.key === targetKey)
          if (idx >= 0) {
            const pos = info.dropPosition < 0 ? idx : idx + 1
            list.splice(pos, 0, drag)
            return true
          }
          for (const n of list) if (n.children.length && insertInto(n.children)) return true
          return false
        }
        insertInto(draft)
      } else {
        const target = findNode(draft, targetKey)
        if (target) target.children.push(drag)
      }
    })
  }

  const importFile = (file: File) => {
    const r = new FileReader()
    r.onload = () => {
      const text = r.result as string
      setContent(text)
      message.success(`已导入本章内容（${countWords(text)} 字）`)
    }
    r.readAsText(file)
  }

  const treeData = useMemo(() => toTreeData(nodes), [nodes])

  const save = async () => {
    if (!title.trim()) { message.warning('请填写书名'); return }
    if (nodes.length === 0) { message.warning('请至少添加一个章节'); return }
    try {
      await createManual(title.trim(), toInput(nodes))
      message.success('书籍已创建')
      onDone()
    } catch (e) {
      message.error(`创建失败：${(e as Error).message}`)
    }
  }

  const aiGenerateToc = async () => {
    const text = tocTextRef.current
    if (!text.trim()) { message.warning('请粘贴目录文本'); return }
    setGeneratingToc(true)
    const configId = resolveConfigId('optimize')
    try {
      const res = await window.api.optimization.generateToc(text, configId)
      if (res.ok && res.toc?.length) {
        keySeq = 0
        const editNodes = tocApiToEdits(res.toc)
        setNodes(editNodes)
        setSelectedKey(editNodes[0]?.key ?? null)
        setExpandedKeys(editNodes.map((n) => n.key))
        setTocModalOpen(false)
        setTocText('')
        message.success(`已生成 ${res.toc.length} 个目录项`)
      } else {
        message.error(res.error ?? '目录生成失败')
      }
    } catch (e) {
      message.error(`目录生成失败：${(e as Error).message}`)
    } finally {
      setGeneratingToc(false)
    }
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: 16, gap: 12 }}>
      <Space style={{ justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={onCancel}>返回</Button>
          <Typography.Text strong style={{ fontSize: 16, whiteSpace: 'nowrap' }}>书名：</Typography.Text>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="请输入书名"
            style={{ width: 360 }}
            size="large"
            autoFocus
          />
          <Button icon={<ThunderboltOutlined />} onClick={() => setTocModalOpen(true)}>AI 生成目录</Button>
        </Space>
        <Button type="primary" icon={<SaveOutlined />} onClick={save}>保存并创建</Button>
      </Space>

      <div style={{ flex: 1, display: 'flex', gap: 12, minHeight: 0 }}>
        <Card size="small" title="目录结构" style={{ width: 340, flexShrink: 0, display: 'flex', flexDirection: 'column' }}
          styles={{ body: { flex: 1, overflow: 'auto', padding: '8px 6px' } }}
          extra={
            <Space size={4}>
              <Tooltip title="新增根章节"><Button size="small" icon={<PlusOutlined />} onClick={addRoot} /></Tooltip>
              <Tooltip title="新增子章节"><Button size="small" icon={<ArrowDownOutlined />} onClick={addChild} disabled={!selected} /></Tooltip>
              <Tooltip title="新增同级"><Button size="small" icon={<ArrowRightOutlined />} onClick={addSibling} disabled={!selected} /></Tooltip>
              <Tooltip title="删除"><Button size="small" danger icon={<DeleteOutlined />} onClick={del} disabled={!selected} /></Tooltip>
            </Space>
          }
        >
          <Tree
            treeData={treeData as any}
            selectedKeys={selectedKey ? [selectedKey] : []}
            expandedKeys={expandedKeys}
            onExpand={(k) => setExpandedKeys(k as string[])}
            onSelect={(k) => setSelectedKey(k[0] ? String(k[0]) : null)}
            draggable
            onDrop={onDrop as any}
            blockNode
            titleRender={(n) => (
              <Input
                size="small"
                variant="borderless"
                value={findNode(nodes, String(n.key))?.title}
                onChange={(e) => setTitleOf(String(n.key), e.target.value)}
                style={{ padding: 0, height: 22 }}
              />
            )}
          />
        </Card>

        <Card size="small" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
          styles={{ body: { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: 12 } }}
          title={selected ? `编辑内容：${selected.title}` : '请选择章节'}
          extra={
            <Button size="small" icon={<ImportOutlined />} disabled={!selected} onClick={() => fileRef.current?.click()}>
              从文件导入本章
            </Button>
          }
        >
          <input ref={fileRef} type="file" accept=".txt,.md" style={{ display: 'none' }} onChange={(e) => { if (e.target.files?.[0]) importFile(e.target.files[0]); e.target.value = '' }} />
          {selected ? (
            <>
              <textarea
                value={selected.content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="在此输入或粘贴本章文本内容…"
                style={{ flex: 1, width: '100%', resize: 'none', border: '1px solid #d9d9d9', borderRadius: 6, padding: 12, fontFamily: 'inherit', fontSize: 14, lineHeight: 1.8 }}
              />
              <Divider style={{ margin: '8px 0' }} />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {countWords(selected.content)} 字 · 约 {Math.ceil(countWords(selected.content) / 2)} tokens
              </Typography.Text>
            </>
          ) : (
            <EmptyState description="选择左侧章节后编辑内容" image="simple" />
          )}
        </Card>
      </div>

      <Modal
        title="AI 生成目录"
        open={tocModalOpen}
        onCancel={() => { setTocModalOpen(false); setTocText('') }}
        footer={[
          <Button key="cancel" onClick={() => { setTocModalOpen(false); setTocText('') }}>取消</Button>,
          <Button key="gen" type="primary" icon={<ThunderboltOutlined />} loading={generatingToc} onClick={aiGenerateToc}>生成目录</Button>
        ]}
        width={560}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
          粘贴目录文本（如从 PDF 或网页复制的章节列表），AI 将识别层级并生成书籍目录。
        </Typography.Paragraph>
        <Input.TextArea
          value={tocText}
          onChange={(e) => { setTocText(e.target.value); tocTextRef.current = e.target.value }}
          placeholder={'第一章 引言\n  1.1 背景介绍\n  1.2 研究目标\n第二章 方法\n  2.1 实验设计\n  2.2 数据采集'}
          rows={10}
          autoFocus
        />
      </Modal>
    </div>
  )
}
