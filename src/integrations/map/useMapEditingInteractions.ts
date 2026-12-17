import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import L from 'leaflet'
import type { NodeContextMenu, NodeSelection, ToolMode } from '../../app/appTypes'
import { projectCoordinate } from '../../domain/mapCoordinates'
import { defaultPoiIcon } from '../../domain/poiIconIds'
import type { MapPoint, Route, RouteNode } from '../../domain/routeModel'
import type { EditProject } from '../../features/project-history/useProjectHistory'
import { uid } from '../../domain/uid'
import { withRoutingInputs } from '../../domain/routeSegments'

type Props = {
  map: L.Map | null
  activeRoute: Route | undefined
  toolMode: ToolMode
  routePropertiesOpen: boolean
  contextMenu: NodeContextMenu | null
  selectedNode: NodeSelection | null
  editProject: EditProject
  setSelectedNode: Dispatch<SetStateAction<NodeSelection | null>>
  setContextMenu: Dispatch<SetStateAction<NodeContextMenu | null>>
  setNotice: Dispatch<SetStateAction<string>>
  openPointEditor: (point: MapPoint, isNew: boolean, clientX: number, clientY: number) => void
}

export function useMapEditingInteractions({
  map,
  activeRoute,
  toolMode,
  routePropertiesOpen,
  contextMenu,
  selectedNode,
  editProject,
  setSelectedNode,
  setContextMenu,
  setNotice,
  openPointEditor,
}: Props) {
  const focusedRouteNodeRef = useRef<string | null>(null)
  const selectedNodeRef = useRef(selectedNode)
  const pointerDownRouteNodeRef = useRef<string | null>(null)
  const activeDragCleanupRef = useRef<(() => void) | null>(null)
  const suppressNextRouteClickRef = useRef(false)
  const suppressClickTimerRef = useRef<number | null>(null)
  const cancelledDragRef = useRef(false)

  const clearRouteNodeFocus = useCallback(() => {
    focusedRouteNodeRef.current = null
    const activeElement = document.activeElement
    if (activeElement instanceof HTMLElement && activeElement.closest('.route-node-wrapper')) {
      activeElement.blur()
    }
    setSelectedNode(null)
  }, [setSelectedNode])

  const dismissContextMenu = useCallback(() => {
    setContextMenu(null)
    if (contextMenu?.keyboard) {
      const marker = map?.getContainer().querySelector('.route-node.selected')?.closest('.route-node-wrapper')
      if (marker instanceof HTMLElement) marker.focus()
    }
  }, [contextMenu, map, setContextMenu])

  useEffect(() => {
    selectedNodeRef.current = selectedNode
  }, [selectedNode])

  useEffect(() => {
    if (!map) return
    const clearSuppressedClick = () => {
      cancelledDragRef.current = false
      suppressNextRouteClickRef.current = false
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current)
      suppressClickTimerRef.current = null
    }
    const onFocusIn = (event: FocusEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.route-node-wrapper')) {
        focusedRouteNodeRef.current = null
      }
    }
    const onMouseUp = () => {
      pointerDownRouteNodeRef.current = null
      if (!cancelledDragRef.current) return
      cancelledDragRef.current = false
      suppressClickTimerRef.current = window.setTimeout(clearSuppressedClick, 350)
    }
    const onMapDragStart = () => clearRouteNodeFocus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (activeDragCleanupRef.current) {
        event.preventDefault()
        event.stopPropagation()
        activeDragCleanupRef.current()
        if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current)
        suppressClickTimerRef.current = null
        suppressNextRouteClickRef.current = true
        cancelledDragRef.current = true
        setNotice('Verschieben abgebrochen.')
        return
      }
      if (!focusedRouteNodeRef.current && !selectedNodeRef.current) return
      event.preventDefault()
      event.stopPropagation()
      clearRouteNodeFocus()
    }
    map.getContainer().addEventListener('mousedown', clearSuppressedClick, true)
    map.on('dragstart', onMapDragStart)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mouseup', onMouseUp)
    window.addEventListener('blur', onMouseUp)
    return () => {
      clearSuppressedClick()
      map.getContainer().removeEventListener('mousedown', clearSuppressedClick, true)
      map.off('dragstart', onMapDragStart)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('blur', onMouseUp)
    }
  }, [map, clearRouteNodeFocus, setNotice])

  useEffect(() => {
    if (toolMode !== 'route' && toolMode !== 'straight') clearRouteNodeFocus()
  }, [clearRouteNodeFocus, toolMode])

  useEffect(() => {
    if (activeRoute?.visibility === 'hidden') {
      clearRouteNodeFocus()
      setContextMenu(null)
    }
  }, [activeRoute?.id, activeRoute?.visibility, clearRouteNodeFocus, setContextMenu])

  useEffect(() => {
    if (!map || !contextMenu) return
    const container = map.getContainer()
    const isMapClick = (event: MouseEvent) =>
      event.button === 0 && !(event.target instanceof Element && event.target.closest('.leaflet-control'))
    const onMouseDown = (event: MouseEvent) => {
      if (!isMapClick(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const onClick = (event: MouseEvent) => {
      if (!isMapClick(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      dismissContextMenu()
    }
    container.addEventListener('mousedown', onMouseDown, true)
    container.addEventListener('click', onClick, true)
    return () => {
      container.removeEventListener('mousedown', onMouseDown, true)
      container.removeEventListener('click', onClick, true)
    }
  }, [map, contextMenu, dismissContextMenu])

  useEffect(() => {
    if (!map) return
    const onClick = (event: L.LeafletMouseEvent) => {
      if (suppressNextRouteClickRef.current) {
        suppressNextRouteClickRef.current = false
        return
      }
      if (routePropertiesOpen) return
      if (contextMenu) {
        dismissContextMenu()
        return
      }
      if (toolMode === 'point') {
        const point: MapPoint = {
          id: uid('point'),
          name: 'Neuer POI',
          description: '',
          coordinate: projectCoordinate(event.latlng),
          source: 'poi',
          icon: defaultPoiIcon,
        }
        openPointEditor(point, true, event.originalEvent.clientX, event.originalEvent.clientY)
        return
      }
      if (toolMode === 'pan' || toolMode === 'measure') return
      if (activeRoute?.visibility === 'hidden') {
        setNotice('Die aktive Route ist ausgeblendet. Blende sie zur Bearbeitung wieder ein.')
        return
      }
      if (!activeRoute) {
        setNotice('Wähle eine Route aus oder lege eine neue Route an.')
        return
      }
      if (!activeRoute.editable) {
        setNotice('Diese Route ist schreibgeschützt.')
        return
      }
      const node: RouteNode = {
        id: uid('node'),
        coordinate: projectCoordinate(event.latlng),
        ...(toolMode === 'straight' && activeRoute.nodes.length > 0 ? { segmentMode: 'straight' } : {}),
      }
      if (!editProject(`Routenpunkt auf „${activeRoute.name}“ hinzugefügt`, (current) => ({
        ...current,
        routes: current.routes.map((route) =>
          route.id === activeRoute.id && route.id === current.activeRouteId
            ? withRoutingInputs(route, [...route.nodes, node])
            : route,
        ),
      }))) return
      clearRouteNodeFocus()
      setNotice(activeRoute.nodes.length === 0
        ? 'Startpunkt gesetzt.'
        : toolMode === 'straight'
          ? 'Routenpunkt mit gerader Verbindung gesetzt.'
          : 'Routenpunkt gesetzt; die Wegberechnung läuft.')
    }
    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
    }
  }, [map, activeRoute, contextMenu, routePropertiesOpen, toolMode, openPointEditor, dismissContextMenu, editProject, setNotice, clearRouteNodeFocus])

  return {
    focusedRouteNodeRef,
    selectedNodeRef,
    pointerDownRouteNodeRef,
    activeDragCleanupRef,
    suppressNextRouteClickRef,
    suppressClickTimerRef,
    clearRouteNodeFocus,
  }
}
