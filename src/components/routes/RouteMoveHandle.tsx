import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'

function dropPosition(list: HTMLElement, x: number, y: number, from: number) {
  const bounds = list.getBoundingClientRect()
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null
  const entries = Array.from(list.children, (entry) => entry.getBoundingClientRect())
  const slot = entries.findIndex((rect) => y < rect.top + rect.height / 2)
  const before = slot < 0 ? entries.length : slot
  const destination = before > from ? before - 1 : before
  if (destination === from) return null
  const target = entries[destination]
  const edge = destination < from ? target.top - 4 : target.bottom + 4
  return {
    destination, left: target.left, width: target.width,
    top: Math.max(bounds.top, Math.min(bounds.bottom - 3, edge - 1)),
  }
}

export function RouteMoveHandle({ name, index, count, onMove }: {
  name: string
  index: number
  count: number
  onMove: (destination: number) => void
}) {
  const handle = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const [hovered, setHovered] = useState(false)
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const [drag, setDrag] = useState<{ list: HTMLElement; pointer: number; start: number } | null>(null)
  const showGrip = hovered || keyboardFocus || drag !== null
  const [preview, setPreview] = useState<{ x: number; y: number; drop: ReturnType<typeof dropPosition> } | null>(null)

  useLayoutEffect(() => {
    if (!restoreFocus.current) return
    restoreFocus.current = false
    handle.current?.focus({ preventScroll: true })
    handle.current?.scrollIntoView({ block: 'nearest' })
  }, [index])

  function finishDrag() {
    setHovered(false)
    setDrag(null)
    setPreview(null)
  }

  useEffect(() => {
    if (!drag) return
    window.addEventListener('blur', finishDrag)
    return () => window.removeEventListener('blur', finishDrag)
  }, [drag])

  const x = preview?.x
  const y = preview?.y
  useEffect(() => {
    if (!drag || x === undefined || y === undefined) return
    const { list } = drag
    const { top, bottom, left, right } = list.getBoundingClientRect()
    if (x < left || x > right || y < top || y > bottom) return
    const step = y < top + 24 ? -10 : y > bottom - 24 ? 10 : 0
    if (!step) return
    const timer = window.setInterval(() => {
      const previous = list.scrollTop
      list.scrollBy(0, step)
      if (list.scrollTop !== previous) setPreview({ x, y, drop: dropPosition(list, x, y, index) })
    }, 30)
    return () => window.clearInterval(timer)
  }, [drag, index, x, y])

  function track(event: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointer !== event.pointerId || Math.abs(event.clientY - drag.start) < 4) return null
    const { clientX: x, clientY: y } = event
    return { x, y, drop: dropPosition(drag.list, x, y, index) }
  }

  return (
    <>
      <div
        ref={handle}
        tabIndex={0}
        className="route-move-target"
        role="slider"
        aria-label={`${name}: Tour verschieben`}
        aria-orientation="vertical"
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={index + 1}
        aria-valuetext={`Position ${index + 1} von ${count}`}
        title="Tour verschieben: ziehen oder Pfeil nach oben/unten drücken"
        onPointerEnter={(event) => setHovered(event.pointerType === 'mouse')}
        onPointerLeave={() => setHovered(false)}
        onFocus={(event) => setKeyboardFocus(event.currentTarget.matches(':focus-visible'))}
        onBlur={() => setKeyboardFocus(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && drag) {
            event.stopPropagation()
            finishDrag()
            return
          }
          if (drag || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
          setKeyboardFocus(true)
          event.preventDefault()
          event.stopPropagation()
          const destination = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
            : index + (event.key === 'ArrowUp' ? -1 : 1)
          if (destination < 0 || destination >= count || destination === index) return
          restoreFocus.current = true
          onMove(destination)
        }}
        onPointerDown={(event) => {
          const list = event.currentTarget.closest<HTMLElement>('.route-list')
          if (!list || event.button !== 0 || drag) return
          event.preventDefault()
          event.currentTarget.focus()
          setKeyboardFocus(false)
          event.currentTarget.setPointerCapture(event.pointerId)
          setDrag({ list, pointer: event.pointerId, start: event.clientY })
        }}
        onPointerMove={(event) => {
          if (!drag) {
            if (event.pointerType === 'mouse') setHovered(true)
            return
          }
          if (drag.pointer !== event.pointerId) return
          setPreview(track(event))
        }}
        onPointerUp={(event) => {
          if (!drag || drag.pointer !== event.pointerId) return
          const drop = track(event)?.drop
          finishDrag()
          if (drop) onMove(drop.destination)
        }}
        onLostPointerCapture={finishDrag}
        onPointerCancel={finishDrag}
      >
        {showGrip && (
          <div className="route-move" aria-hidden="true">
            <svg width="16" height="22" viewBox="0 0 16 22" fill="currentColor">
              {[5, 11, 17].map((y) => (
                <g key={y}><circle cx="5" cy={y} r="1.5" /><circle cx="11" cy={y} r="1.5" /></g>
              ))}
            </svg>
          </div>
        )}
      </div>
      {preview?.drop && createPortal(
        <div className="route-drop" aria-hidden="true" style={{
          top: preview.drop.top, left: preview.drop.left, width: preview.drop.width,
        }}>
          <span style={{ top: preview.y - preview.drop.top + 10 }}>{name}</span>
        </div>, document.body,
      )}
    </>
  )
}
