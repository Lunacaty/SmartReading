import { useCallback, useRef, useState } from 'react'
import { Upload, Button, Image as AntImage, App as AntdApp } from 'antd'
import { PictureOutlined, DeleteOutlined } from '@ant-design/icons'
import type { ChatAttachment } from '@shared/types'

interface Props {
  attachments: ChatAttachment[]
  onChange: (atts: ChatAttachment[]) => void
}

const MAX_DIM = 1280
const QUALITY = 0.82

async function compressImage(file: File): Promise<ChatAttachment> {
  const dataUrl = await readAsDataUrl(file)
  if (!file.type.startsWith('image/')) {
    return { kind: 'image', mime: file.type, dataUrl, name: file.name }
  }
  try {
    const img = await loadImage(dataUrl)
    const { width, height } = fit(img.width, img.height, MAX_DIM)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, width, height)
    const out = canvas.toDataURL('image/jpeg', QUALITY)
    return { kind: 'image', mime: 'image/jpeg', dataUrl: out, name: file.name }
  } catch {
    return { kind: 'image', mime: file.type, dataUrl, name: file.name }
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

function fit(w: number, h: number, max: number) {
  if (w <= max && h <= max) return { width: w, height: h }
  const r = w > h ? max / w : max / h
  return { width: Math.round(w * r), height: Math.round(h * r) }
}

export default function MultimodalInput({ attachments, onChange }: Props) {
  const { message } = AntdApp.useApp()
  const dragRef = useRef<HTMLDivElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!list.length) {
      message.warning('仅支持图片文件')
      return
    }
    const newAtts = await Promise.all(list.map(compressImage))
    onChange([...attachments, ...newAtts])
  }, [attachments, onChange, message])

  const onPaste = useCallback(
    (e: React.ClipboardEvent) => {
      const files = Array.from(e.clipboardData.items)
        .map((i) => i.getAsFile())
        .filter((f): f is File => !!f && f.type.startsWith('image/'))
      if (files.length) {
        e.preventDefault()
        addFiles(files)
      }
    },
    [addFiles]
  )

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files)
    },
    [addFiles]
  )

  return (
    <div
      ref={dragRef}
      onPaste={onPaste}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      style={{ border: dragOver ? '1px dashed #1677ff' : '1px dashed transparent', borderRadius: 6 }}
    >
      {attachments.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8, padding: 6 }}>
          {attachments.map((a, i) => (
            <div key={i} style={{ position: 'relative', width: 64, height: 64 }}>
              <AntImage src={a.dataUrl} width={64} height={64} style={{ objectFit: 'cover', borderRadius: 4 }} />
              <Button
                size="small"
                type="primary"
                danger
                shape="circle"
                icon={<DeleteOutlined />}
                style={{ position: 'absolute', top: -8, right: -8, width: 18, height: 18, minWidth: 18, padding: 0 }}
                onClick={() => onChange(attachments.filter((_, idx) => idx !== i))}
              />
            </div>
          ))}
        </div>
      )}
      <Upload beforeUpload={(f) => { addFiles([f]); return false }} accept="image/*" multiple showUploadList={false}>
        <Button size="small" icon={<PictureOutlined />} type="text">
          添加/粘贴图片试题
        </Button>
      </Upload>
    </div>
  )
}
