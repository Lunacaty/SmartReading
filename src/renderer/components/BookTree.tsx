import { useMemo } from 'react'
import { Tree, Button, Space, Tooltip, Dropdown, App as AntdApp, Badge, theme } from 'antd'
import type { TreeDataNode } from 'antd'
import {
  PlusOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
  FileTextOutlined,
  EditOutlined,
  DeleteOutlined
} from '@ant-design/icons'
import type { TocNode } from '@shared/types'
import { useBookStore } from '../store/useBookStore'
import { useNoteStore } from '../store/useNoteStore'

type DragInfo = { node: TreeDataNode; dragNode: TreeDataNode; dropPosition: number; dropToGap: boolean }

function toTreeData(nodes: TocNode[], generating: Set<number>): TreeDataNode[] {
  return nodes.map((n) => ({
    key: n.id,
    title: n.title + ` (L${n.level})`,
    children: n.children?.length ? toTreeData(n.children as TocNode[], generating) : undefined,
    icon: renderStatusIcon(n, generating)
  }))
}

function renderStatusIcon(node: TocNode, generating: Set<number>) {
  if (generating.has(node.id) || node.note_status === 'generating') {
    return <Badge status="processing" />
  }
  if (node.note_status === 'failed') return <Badge status="error" />
  if (node.note_status === 'done') return <FileTextOutlined style={{ color: '#52c41a' }} />
  return <span style={{ display: 'inline-block', width: 8 }} />
}

interface Props {
  onGenerateNode: (nodeId: number) => void
  onGenerateAll: () => void
  onRegenerateAll: () => void
  onFixLevels: () => void
  onQuiz: (nodeId: number) => void
  onRename: (node: TocNode) => void
}

export default function BookTree({ onGenerateNode, onGenerateAll, onRegenerateAll, onFixLevels, onQuiz, onRename }: Props) {
  const { toc, selectedNodeId, selectNode, moveNode, addNode, deleteNode, refreshToc } = useBookStore()
  const generating = useNoteStore((s) => s.generatingNodeIds)
  const { modal } = AntdApp.useApp()
  const { token } = theme.useToken()

  const treeData = useMemo(() => toTreeData(toc, generating), [toc, generating])

  const onDrop = (info: DragInfo) => {
    const dragId = Number(info.dragNode.key)
    const targetId = Number(info.node.key)
    const dropPos = info.dropPosition
    if (info.dropToGap) {
      const target = findNode(toc, targetId)
      moveNode(dragId, target?.parent_id ?? null, Math.max(0, dropPos))
    } else {
      moveNode(dragId, targetId, 0)
    }
  }

  const addRoot = () => {
    modal.confirm({
      title: '新增章节',
      content: <AddNodeForm onConfirm={(title) => addNode(null, title, 1, '')} />,
      onOk: () => Promise.resolve(),
      onCancel: () => {}
    })
  }

  const buildMenu = (node: TocNode) => ({
    items: [
      { key: 'add-child', label: '新增子章节', icon: <PlusOutlined />, onClick: () => addChild(node) },
      { key: 'add-sibling', label: '新增同级', icon: <PlusOutlined />, onClick: () => addNode(node.parent_id, '新章节', node.level, '') },
      { key: 'rename', label: '重命名', icon: <EditOutlined />, onClick: () => onRename(node) },
      { key: 'gen', label: '生成笔记', icon: <ThunderboltOutlined />, onClick: () => onGenerateNode(node.id) },
      { key: 'quiz', label: '生成本章试题', icon: <FileTextOutlined />, onClick: () => onQuiz(node.id) },
      { type: 'divider' as const },
      { key: 'del', label: '删除', icon: <DeleteOutlined />, danger: true, onClick: () => delNode(node) }
    ]
  })

  const addChild = (node: TocNode) => {
    const title = prompt('子章节标题') ?? ''
    if (title.trim()) addNode(node.id, title.trim(), node.level + 1, '')
  }

  const delNode = (node: TocNode) => {
    modal.confirm({
      title: '确认删除',
      content: `删除「${node.title}」及其所有子节点？`,
      okText: '删除',
      okType: 'danger',
      onOk: () => deleteNode(node.id)
    })
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '8px 10px', borderBottom: `1px solid ${token.colorBorderSecondary}`, display: 'flex', justifyContent: 'space-between' }}>
        <Space size={4}>
          <Tooltip title="新增根章节">
            <Button size="small" icon={<PlusOutlined />} onClick={addRoot} />
          </Tooltip>
          <Tooltip title="刷新">
            <Button size="small" icon={<ReloadOutlined />} onClick={refreshToc} />
          </Tooltip>
          <Tooltip title="修复目录层级">
            <Button size="small" onClick={onFixLevels}>Lv</Button>
          </Tooltip>
        </Space>
        <Dropdown
          menu={{
            items: [
              { key: '1', label: '生成未完成章节', icon: <ThunderboltOutlined />, onClick: onGenerateAll },
              { key: '2', label: '全部重新生成', icon: <ReloadOutlined />, onClick: onRegenerateAll }
            ]
          }}
          trigger={['click']}
        >
          <Button size="small" icon={<ThunderboltOutlined />}>批量生成</Button>
        </Dropdown>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '4px 6px' }}>
        <Tree
          treeData={treeData as any}
          selectedKeys={selectedNodeId ? [selectedNodeId] : []}
          onSelect={(keys) => selectNode(keys[0] ? Number(keys[0]) : null)}
          draggable
          onDrop={onDrop as any}
          blockNode
          showIcon
          showLine={{ showLeafIcon: false }}
          titleRender={(node) => (
            <Dropdown menu={buildMenu(findNode(toc, Number(node.key))!)} trigger={['contextMenu']}>
              <span>{node.title as any}</span>
            </Dropdown>
          )}
        />
      </div>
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

function AddNodeForm({ onConfirm }: { onConfirm: (title: string) => void }) {
  return (
    <input
      autoFocus
      placeholder="章节标题"
      style={{ width: '100%', padding: '6px 8px', border: '1px solid #d9d9d9', borderRadius: 6 }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          const v = (e.target as HTMLInputElement).value.trim()
          if (v) onConfirm(v)
        }
      }}
    />
  )
}
