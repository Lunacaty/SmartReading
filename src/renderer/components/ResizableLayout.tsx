import { useEffect, useRef, useState, type ReactNode } from 'react'
import { theme } from 'antd'
import { useSettingsStore } from '../store/useSettingsStore'

interface Props {
  tree: ReactNode
  note: ReactNode
  chat: ReactNode
}

export default function ResizableLayout({ tree, note, chat }: Props) {
  const { panelWidths, setPanelWidths } = useSettingsStore()
  const { token } = theme.useToken()
  const [active, setActive] = useState<number | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const startRef = useRef({ x: 0, tree: 0, note: 0 })

  const onDown = (e: React.MouseEvent, handle: number) => {
    e.preventDefault()
    setActive(handle)
    startRef.current = { x: e.clientX, tree: panelWidths.tree, note: panelWidths.note }
  }

  useEffect(() => {
    if (active === null) return
    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - startRef.current.x
      if (active === 1) {
        const tree = Math.max(180, Math.min(480, startRef.current.tree + dx))
        setPanelWidths({ tree, note: startRef.current.note - (tree - startRef.current.tree) })
      } else {
        const note = Math.max(320, Math.min(900, startRef.current.note + dx))
        setPanelWidths({ ...panelWidths, note })
      }
    }
    const onUp = () => setActive(null)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [active, panelWidths, setPanelWidths])

  return (
    <div ref={containerRef} style={{ display: 'flex', height: '100%', width: '100%' }}>
      <div className="resizable-pane" style={{ width: panelWidths.tree, flexShrink: 0, borderRight: `1px solid ${token.colorBorderSecondary}` }}>
        {tree}
      </div>
      <div className={`resize-handle ${active === 1 ? 'active' : ''}`} onMouseDown={(e) => onDown(e, 1)} />
      <div className="resizable-pane" style={{ width: panelWidths.note, flexShrink: 0 }}>
        {note}
      </div>
      <div className={`resize-handle ${active === 2 ? 'active' : ''}`} onMouseDown={(e) => onDown(e, 2)} />
      <div className="resizable-pane" style={{ flex: 1, minWidth: 320, borderLeft: `1px solid ${token.colorBorderSecondary}` }}>
        {chat}
      </div>
    </div>
  )
}
