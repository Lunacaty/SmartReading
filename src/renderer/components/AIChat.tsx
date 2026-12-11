import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Input, Button, Space, Tooltip, Switch, Spin, App as AntdApp, Image as AntImage, theme } from 'antd'
import { SendOutlined, StopOutlined, ClearOutlined, SearchOutlined } from '@ant-design/icons'
import { useChatStore } from '../store/useChatStore'
import { useBookStore } from '../store/useBookStore'
import { useSettingsStore } from '../store/useSettingsStore'
import MultimodalInput from './MultimodalInput'
import EmptyState from './EmptyState'
import type { ChatAttachment } from '@shared/types'

export default function AIChat() {
  const { currentBook, selectedNodeId } = useBookStore()
  const { messages, streaming, streamText, useRag, send, cancel, clear, multimodal, setUseRag, loadHistory, reset } = useChatStore()
  const defaultConfigId = useSettingsStore((s) => s.defaultConfigId)
  const { token } = theme.useToken()
  const { message } = AntdApp.useApp()
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<ChatAttachment[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    reset()
    if (currentBook) loadHistory(currentBook.id, selectedNodeId)
  }, [currentBook?.id, selectedNodeId, reset, loadHistory])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, streamText])

  const handleSend = async () => {
    if (!currentBook) return
    const text = input.trim()
    if (!text && attachments.length === 0) return
    setInput('')
    if (attachments.length > 0) {
      try {
        await multimodal(defaultConfigId, currentBook.id, selectedNodeId, text, attachments)
        setAttachments([])
      } catch (e) {
        message.error(`多模态解析失败：${(e as Error).message}`)
      }
      return
    }
    try {
      await send(currentBook.id, selectedNodeId, text, defaultConfigId)
    } catch (e) {
      message.error(`发送失败：${(e as Error).message}`)
    }
  }

  const handleClear = async () => {
    if (!currentBook) return
    await clear(currentBook.id, selectedNodeId)
    message.success('已清空对话')
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: token.colorFillQuaternary }}>
      <div ref={scrollRef} style={{ flex: 1, overflow: 'auto', padding: '16px 14px' }}>
        {messages.length === 0 && !streaming && <EmptyState description="向 AI 提问，结合当前章节笔记作答" image="simple" />}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {messages.map((m) => (
            <div key={m.id} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div className={`chat-bubble ${m.role}`}>
                {m.attachments && m.attachments.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                    {m.attachments.map((a, i) => (
                      <AntImage key={i} src={a.dataUrl} width={90} height={90} style={{ objectFit: 'cover', borderRadius: 4 }} />
                    ))}
                  </div>
                )}
                {m.role === 'assistant' ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                ) : (
                  m.content
                )}
              </div>
            </div>
          ))}
          {streaming && (
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div className="chat-bubble assistant typing-cursor">
                {streamText ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamText}</ReactMarkdown> : <Spin size="small" />}
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, padding: '10px 12px', background: token.colorBgContainer }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <Space size={12}>
            <Tooltip title="开启后跨章节检索相关内容">
              <Space size={4}>
                <SearchOutlined />
                <span style={{ fontSize: 12 }}>跨章节</span>
                <Switch size="small" checked={useRag} onChange={setUseRag} />
              </Space>
            </Tooltip>
          </Space>
          <Button size="small" type="text" icon={<ClearOutlined />} onClick={handleClear}>清空</Button>
        </div>

        <MultimodalInput attachments={attachments} onChange={setAttachments} />

        <Input.TextArea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={attachments.length ? '可输入补充说明（可选）' : '输入问题，回车发送…'}
          autoSize={{ minRows: 1, maxRows: 5 }}
          onPressEnter={(e) => {
            if (!e.shiftKey) {
              e.preventDefault()
              if (!streaming) handleSend()
            }
          }}
          style={{ marginTop: 8 }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          {streaming ? (
            <Button danger icon={<StopOutlined />} onClick={cancel}>停止</Button>
          ) : (
            <Button type="primary" icon={<SendOutlined />} onClick={handleSend} disabled={!input.trim() && attachments.length === 0}>
              {attachments.length ? '解析图片试题' : '发送'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
