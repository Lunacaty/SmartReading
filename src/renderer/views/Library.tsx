import { useEffect, useState } from 'react'
import { Button, Card, Dropdown, Modal, Input, Space, App as AntdApp, Tag, Empty, Spin } from 'antd'
import {
  PlusOutlined,
  ImportOutlined,
  EditOutlined,
  BookOutlined,
  DeleteOutlined,
  FileTextOutlined,
  ExperimentOutlined
} from '@ant-design/icons'
import { useBookStore } from '../store/useBookStore'
import type { Book } from '@shared/types'

interface Props {
  onOpen: () => void
  onCreateManual: () => void
  onOptimize: (filePath: string) => void
}

export default function Library({ onOpen, onCreateManual, onOptimize }: Props) {
  const { books, loading, loadBooks, openBook, importFile, deleteBook, updateBook } = useBookStore()
  const { message, modal } = AntdApp.useApp()
  const [importing, setImporting] = useState(false)
  const [renameBook, setRenameBook] = useState<Book | null>(null)
  const [renameVal, setRenameVal] = useState('')

  useEffect(() => {
    loadBooks()
  }, [loadBooks])

  const handleImport = async () => {
    setImporting(true)
    try {
      const book = await importFile()
      if (book) {
        message.success(`已导入《${book.title}》`)
        await openBook(book.id)
        onOpen()
      }
    } catch (e) {
      message.error(`导入失败：${(e as Error).message}`)
    } finally {
      setImporting(false)
    }
  }

  const handleOptimizedImport = async () => {
    message.loading({ content: '正在打开文件选择器…', key: 'opt', duration: 2 })
    try {
      const filePath = await window.api.book.selectFile()
      console.log('[OptImport] selected file:', filePath)
      if (filePath) {
        message.loading({ content: '文件已选，正在进入优化…', key: 'opt', duration: 1 })
        onOptimize(filePath)
      } else {
        message.info({ content: '已取消', key: 'opt' })
      }
    } catch (e) {
      console.error('[OptImport] error:', e)
      message.error({ content: `文件选择失败：${(e as Error).message}`, key: 'opt' })
    }
  }

  const handleOpen = async (book: Book) => {
    await openBook(book.id)
    onOpen()
  }

  const handleDelete = (book: Book) => {
    modal.confirm({
      title: '删除书籍',
      content: `确认删除《${book.title}》及其所有笔记、对话与试题？此操作不可恢复。`,
      okText: '删除',
      okType: 'danger',
      onOk: () => deleteBook(book.id)
    })
  }

  const handleRename = (book: Book) => {
    setRenameBook(book)
    setRenameVal(book.title)
  }

  const confirmRename = async () => {
    if (renameBook && renameVal.trim()) {
      await updateBook(renameBook.id, { title: renameVal.trim() })
    }
    setRenameBook(null)
  }

  const newMenu = {
    items: [
      { key: 'import', label: '导入文档（docx/txt/md）', icon: <ImportOutlined />, onClick: handleImport },
      { key: 'optimize', label: '导入并优化结构（AI 清理乱码）', icon: <ExperimentOutlined />, onClick: handleOptimizedImport },
      { type: 'divider' as const },
      { key: 'manual', label: '自拟结构创建', icon: <EditOutlined />, onClick: onCreateManual }
    ]
  }

  return (
    <div style={{ height: '100%', overflow: 'auto', padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ margin: 0 }}>书库</h2>
        <Dropdown menu={newMenu} placement="bottomRight">
          <Button type="primary" icon={<PlusOutlined />} loading={importing}>新建书籍</Button>
        </Dropdown>
      </div>

      {loading ? (
        <div className="empty-wrap"><Spin /></div>
      ) : books.length === 0 ? (
        <Empty description="书库为空，点击「新建书籍」开始" style={{ marginTop: 80 }}>
          <Dropdown menu={newMenu} placement="bottomCenter">
            <Button type="primary" icon={<PlusOutlined />}>新建书籍</Button>
          </Dropdown>
        </Empty>
      ) : (
        <div className="library-grid">
          {books.map((book) => (
            <Card
              key={book.id}
              className="book-card"
              hoverable
              onClick={() => handleOpen(book)}
              styles={{ body: { padding: 18, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' } }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <BookOutlined style={{ color: '#1677ff', fontSize: 18 }} />
                  <span style={{ fontWeight: 600, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{book.title}</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Tag color={book.create_method === 'auto_parse' ? 'blue' : 'cyan'}>
                    {book.create_method === 'auto_parse' ? '导入' : '自拟'}
                  </Tag>
                  <Tag>{book.format}</Tag>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#999', fontSize: 12 }}>
                <span><FileTextOutlined /> {new Date(book.updated_at).toLocaleDateString()}</span>
                <Space size={2}>
                  <Button size="small" type="text" icon={<EditOutlined />} onClick={(e) => { e.stopPropagation(); handleRename(book) }} />
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={(e) => { e.stopPropagation(); handleDelete(book) }}
                  />
                </Space>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        title="修改书名"
        open={!!renameBook}
        onOk={confirmRename}
        onCancel={() => setRenameBook(null)}
        okText="保存"
      >
        <Input value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onPressEnter={confirmRename} autoFocus />
      </Modal>
    </div>
  )
}
