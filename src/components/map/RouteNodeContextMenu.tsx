import { useLayoutEffect, useRef } from 'react'
import type { NodeContextMenu, ToolMode } from '../../app/appTypes'
import type { Route, RouteSegmentMode } from '../../domain/routeModel'

type Props = {
  menu: NodeContextMenu
  route: Route | undefined
  toolMode: ToolMode
  onModeChange: (mode: RouteSegmentMode) => void
  onRetry: () => void
  onDelete: () => void
  onClose: () => void
  onReturnFocus: () => void
}

export function RouteNodeContextMenu({
  menu, route, toolMode, onModeChange, onRetry, onDelete, onClose, onReturnFocus,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null)
  const editing = toolMode === 'route' || toolMode === 'straight'
  const index = route?.nodes.findIndex((node) => node.id === menu.nodeId) ?? -1
  const node = route?.nodes[index]
  const mode = node?.segmentMode ?? 'routed'
  const failure = route?.routingFailures?.find((item) => item.nodeId === menu.nodeId)

  useLayoutEffect(() => {
    const element = menuRef.current
    if (!element) return
    const bounds = element.getBoundingClientRect()
    element.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - bounds.width - 8))}px`
    element.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - bounds.height - 8))}px`
    if (menu.keyboard) element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [menu])

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: menu.x, top: menu.y }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        onClose()
        onReturnFocus()
      }}
      role="group"
      aria-label="Routenpunkt-Aktionen"
    >
      {route?.editable && index > 0 && node && (
        <>
          <button disabled={!editing} aria-pressed={mode === 'routed'} onClick={() => {
            onModeChange('routed')
            if (menu.keyboard) onReturnFocus()
          }}>
            {mode === 'routed' ? '✓ ' : ''}Wegen folgen
          </button>
          <button disabled={!editing} aria-pressed={mode === 'straight'} onClick={() => {
            onModeChange('straight')
            if (menu.keyboard) onReturnFocus()
          }}>
            {mode === 'straight' ? '✓ ' : ''}Gerade Linie
          </button>
          {failure && (
            <button disabled={!editing} onClick={() => {
              onRetry()
              if (menu.keyboard) onReturnFocus()
            }}>Berechnung erneut versuchen</button>
          )}
        </>
      )}
      <button className="danger" onClick={onDelete} disabled={!editing || !route?.editable}>
        Routenpunkt löschen
      </button>
      <button onClick={() => {
        onClose()
        if (menu.keyboard) onReturnFocus()
      }}>Abbrechen</button>
    </div>
  )
}
