import { useLayoutEffect, useRef } from 'react'
import type { MapMenu, ToolMode } from '../../app/appTypes'
import type { Route, RouteSegmentMode } from '../../domain/routeModel'
import { onlineMaps, type OnlineMap } from '../../features/online-maps/useOnlineMaps'

type Props = {
  menu: MapMenu
  route: Route | undefined
  toolMode: ToolMode
  onModeChange: (mode: RouteSegmentMode) => void
  onRetry: () => void
  onDelete: () => void
  onSplit?: () => void
  onClose: () => void
  onOpenMap: (provider: OnlineMap) => void
}

export function MapContextMenu({
  menu, route, toolMode, onModeChange, onRetry, onDelete, onClose, onOpenMap, onSplit,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null)
  const editing = toolMode === 'route' || toolMode === 'straight'
  const index = route?.nodes.findIndex((node) => node.id === menu.node?.nodeId) ?? -1
  const node = route?.nodes[index]
  const mode = node?.segmentMode ?? 'routed'
  const failure = route?.routingFailures?.find((item) => item.nodeId === menu.node?.nodeId)

  function close() {
    onClose()
    if (menu.keyboard) menu.returnFocus()
  }

  useLayoutEffect(() => {
    const element = menuRef.current
    if (!element) return
    const bounds = element.getBoundingClientRect()
    const left = menu.x + 16 + bounds.width <= window.innerWidth - 8 ? menu.x + 16 : menu.x - bounds.width - 16
    element.style.left = `${Math.max(8, left)}px`
    element.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - bounds.height - 8))}px`
    if (menu.keyboard) element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [menu])

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: menu.x, top: menu.y }}
      onClick={(event) => event.stopPropagation()}
      role="group"
      aria-label={node ? 'Routenpunkt-Aktionen' : onSplit ? 'Routenaktionen' : 'Onlinekarten'}
    >
      <span className="map-menu-target" aria-hidden="true" style={{ left: menu.x, top: menu.y }} />
      {onSplit && <button onClick={onSplit}>Hier trennen</button>}
      {route?.editable && index > 0 && node && (
        <>
          <button disabled={!editing} aria-pressed={mode === 'routed'} onClick={() => {
            onModeChange('routed')
            if (menu.keyboard) menu.returnFocus()
          }}>
            {mode === 'routed' ? '✓ ' : ''}Wegen folgen
          </button>
          <button disabled={!editing} aria-pressed={mode === 'straight'} onClick={() => {
            onModeChange('straight')
            if (menu.keyboard) menu.returnFocus()
          }}>
            {mode === 'straight' ? '✓ ' : ''}Gerade Linie
          </button>
          {failure && (
            <button disabled={!editing} onClick={() => {
              onRetry()
              if (menu.keyboard) menu.returnFocus()
            }}>Berechnung erneut versuchen</button>
          )}
        </>
      )}
      {node && (
        <>
          <button className="danger" onClick={onDelete} disabled={!editing || !route?.editable}>
            Routenpunkt löschen
          </button>
          <button onClick={close}>Abbrechen</button>
          <hr />
        </>
      )}
      {onlineMaps.map((provider) => (
        <button key={provider.name} onClick={() => {
          close()
          onOpenMap(provider)
        }}>In {provider.name} öffnen</button>
      ))}
    </div>
  )
}
