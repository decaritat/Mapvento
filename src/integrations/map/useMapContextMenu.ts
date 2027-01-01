import { useCallback, useEffect } from 'react'
import L from 'leaflet'
import type { MapMenu, NodeSelection } from '../../app/appTypes'
import { projectCoordinate } from './mapCoordinates'

function isMenuKey(event: KeyboardEvent) {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')
}

export type BindMarkerMenu = (marker: L.Marker, node?: NodeSelection) => void

export function useMapContextMenu(
  map: L.Map | null,
  menu: MapMenu | null,
  setMenu: (menu: MapMenu | null) => void,
  setSelectedNode: (node: NodeSelection) => void,
  dialogOpen: boolean,
) {
  const open = useCallback((latlng: L.LatLng, event: MouseEvent | KeyboardEvent, marker?: L.Marker, node?: NodeSelection) => {
    if (!map || dialogOpen) return
    event.preventDefault()
    event.stopPropagation()
    const container = map.getContainer()
    const bounds = container.getBoundingClientRect()
    const position = map.latLngToContainerPoint(latlng)
    if (node && marker?.options.interactive) setSelectedNode(node)
    setMenu({
      x: bounds.left + position.x,
      y: bounds.top + position.y,
      coordinate: projectCoordinate(latlng),
      zoom: map.getZoom(),
      node,
      onRouteLine: event.target instanceof Element && event.target.classList.contains('active-route-line'),
      keyboard: event instanceof KeyboardEvent,
      returnFocus: () => {
        const element = marker?.getElement()
        const target = element && element.tabIndex >= 0 ? element : container
        target.focus({ preventScroll: true })
      },
    })
  }, [map, dialogOpen, setMenu, setSelectedNode])

  const bindMarkerMenu: BindMarkerMenu = useCallback((marker, node) => {
    const element = marker.getElement()
    if (!element) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (isMenuKey(event)) open(marker.getLatLng(), event, marker, node)
    }
    const onContextMenu = (event: MouseEvent) => open(marker.getLatLng(), event, marker, node)
    const onLeafletMenu = (event: L.LeafletMouseEvent) => onContextMenu(event.originalEvent)
    element.addEventListener('keydown', onKeyDown)
    // Non-interactive markers must still pass normal clicks through to the measurement tool.
    if (!marker.options.interactive) element.addEventListener('contextmenu', onContextMenu)
    marker.on('contextmenu', onLeafletMenu)
    marker.once('remove', () => {
      element.removeEventListener('keydown', onKeyDown)
      element.removeEventListener('contextmenu', onContextMenu)
      marker.off('contextmenu', onLeafletMenu)
    })
  }, [open])

  useEffect(() => {
    if (!map) return
    const container = map.getContainer()
    const onContextMenu = (event: L.LeafletMouseEvent) => {
      const target = event.originalEvent.target
      if (target instanceof Element && target.closest('.leaflet-control')) return
      open(event.latlng, event.originalEvent)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target === container && isMenuKey(event)) open(map.getCenter(), event)
    }
    map.on('contextmenu', onContextMenu)
    container.addEventListener('keydown', onKeyDown)
    return () => {
      map.off('contextmenu', onContextMenu)
      container.removeEventListener('keydown', onKeyDown)
    }
  }, [map, open])

  useEffect(() => {
    if (!map || !menu) return
    const container = map.getContainer()
    const close = () => setMenu(null)
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close()
      menu.returnFocus()
    }
    const onMapClick = (event: MouseEvent) => {
      if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest('.leaflet-control')) return
      // Allow a pan on the background, but never start a waypoint or route edit.
      if (event.type === 'mousedown' && !event.target.closest('.leaflet-interactive')) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.type === 'click') {
        close()
        if (menu.keyboard) menu.returnFocus()
      }
    }
    map.on('movestart zoomstart resize', close)
    document.addEventListener('keydown', onEscape, true)
    container.addEventListener('mousedown', onMapClick, true)
    container.addEventListener('click', onMapClick, true)
    return () => {
      map.off('movestart zoomstart resize', close)
      document.removeEventListener('keydown', onEscape, true)
      container.removeEventListener('mousedown', onMapClick, true)
      container.removeEventListener('click', onMapClick, true)
    }
  }, [map, menu, setMenu])

  return bindMarkerMenu
}
