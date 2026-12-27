import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import L from 'leaflet'
import type { MutableRefObject } from 'react'
import type { NodeSelection, ToolMode } from '../../app/appTypes'
import type { BindMarkerMenu } from './useMapContextMenu'
import { projectCoordinate } from './mapCoordinates'
import { getDisplayedRouteCoordinates, type Coordinate, type MapPoint, type ProjectFile } from '../../domain/routeModel'
import { getEffectivePoiVisibility, getRouteVisibilities } from '../../domain/visibility'
import { createPoiMarkerIcon, watchPoiMarkerLayout, type PoiMarkerEntry } from './poiMarkerLayout'
import type { PoiPlacement } from './poiCollisionLayout'
import type { EditProject } from '../../features/project-history/useProjectHistory'

type Props = {
  map: L.Map | null
  project: ProjectFile
  editProject: EditProject
  setDragging: (dragging: boolean) => void
  suppressClickTimerRef: MutableRefObject<number | null>
  routePropertiesOpen: boolean
  toolMode: ToolMode
  selectedNode: NodeSelection | null
  selectedPoiId: string | null
  selectPoiFromMap: (pointId: string) => void
  selectedNodeRef: MutableRefObject<NodeSelection | null>
  focusedRouteNodeRef: MutableRefObject<string | null>
  pointerDownRouteNodeRef: MutableRefObject<string | null>
  setSelectedNode: (selection: NodeSelection | null) => void
  bindMarkerMenu: BindMarkerMenu
  setNotice: (notice: string) => void
  updateNode: (routeId: string, nodeId: string, coordinate: Coordinate) => boolean
  openPointEditor: (point: MapPoint, isNew: boolean, clientX: number, clientY: number) => void
  clearRouteNodeFocus: () => void
  activeDragCleanupRef: MutableRefObject<(() => void) | null>
  suppressNextRouteClickRef: MutableRefObject<boolean>
}

export function useMapPointLayers({
  map,
  project,
  editProject,
  setDragging,
  suppressClickTimerRef,
  routePropertiesOpen,
  toolMode,
  selectedNode,
  selectedPoiId,
  selectPoiFromMap,
  selectedNodeRef,
  focusedRouteNodeRef,
  pointerDownRouteNodeRef,
  setSelectedNode,
  bindMarkerMenu,
  setNotice,
  updateNode,
  openPointEditor,
  clearRouteNodeFocus,
  activeDragCleanupRef,
  suppressNextRouteClickRef,
}: Props) {
  const markersRef = useRef<L.Layer[]>([])
  const routeNodeMarkersRef = useRef(new Map<string, { marker: L.Marker; routeId: string; nodeId: string }>())
  const poiPlacementsRef = useRef(new Map<string, PoiPlacement>())
  const poiMarkersRef = useRef(new Map<string, L.Marker>())
  const selectedPoiRef = useRef(selectedPoiId)
  useLayoutEffect(() => {
    selectedPoiRef.current = selectedPoiId
    poiMarkersRef.current.forEach((marker, pointId) => {
      marker.getElement()?.classList.toggle('point-marker-selected', pointId === selectedPoiId)
    })
  }, [selectedPoiId])
  // A routing response must not tear down the marker under the pointer.
  // The commit still applies to the latest project, not this render snapshot.
  const [held, setHeld] = useState<{ routes: ProjectFile['routes']; move: Props['updateNode'] } | null>(null)
  const routes = held?.routes ?? project.routes
  const move = held?.move ?? updateNode

  useEffect(() => {
    if (!map) return
    const routeNodeMarkers = routeNodeMarkersRef.current
    const pointMarkers = poiMarkersRef.current
    pointMarkers.clear()
    const poiMarkers: PoiMarkerEntry[] = []
    markersRef.current.forEach((marker) => marker.removeFrom(map))
    markersRef.current = []
    routeNodeMarkers.clear()
    const markerDragCleanups: Array<() => void> = []
    function bindDrag(marker: L.Marker, commit: (coordinate: Coordinate) => boolean) {
      if (!marker.options.draggable) return
      const element = marker.getElement()
      const original = marker.getLatLng()
      const clearDrag = () => {
        document.removeEventListener('mouseup', clearDrag)
        window.removeEventListener('blur', cancelDrag)
        if (activeDragCleanupRef.current === cancelDrag) {
          activeDragCleanupRef.current = null
          setHeld(null)
          setDragging(false)
        }
      }
      const cancelDrag = () => {
        marker.dragging?.disable()
        marker.setLatLng(original)
        marker.dragging?.enable()
        clearDrag()
      }
      const startDrag = (event?: MouseEvent) => {
        if (activeDragCleanupRef.current || (event && (event.button !== 0 || event.shiftKey))) return
        activeDragCleanupRef.current = cancelDrag
        setHeld({ routes, move })
        setDragging(true)
        document.addEventListener('mouseup', clearDrag)
        window.addEventListener('blur', cancelDrag)
      }
      element?.addEventListener('mousedown', startDrag, true)
      marker.on('dragstart', () => startDrag())
      marker.on('dragend', () => {
        clearDrag()
        suppressNextRouteClickRef.current = true
        if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current)
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressNextRouteClickRef.current = false
          suppressClickTimerRef.current = null
        }, 350)
        if (!commit(projectCoordinate(marker.getLatLng()))) marker.setLatLng(original)
      })
      markerDragCleanups.push(() => {
        element?.removeEventListener('mousedown', startDrag, true)
        if (activeDragCleanupRef.current === cancelDrag) cancelDrag()
      })
    }
    routes.forEach((route) => {
      if (!route.editable || route.visibility === 'hidden') return
      const active = route.id === project.activeRouteId
      route.nodes.forEach((node, index) => {
        const start = index === 0
        const end = index === route.nodes.length - 1 && route.nodes.length > 1
        const straight = !start && node.segmentMode === 'straight'
        const positionClass = start ? 'start' : end ? 'end' : 'waypoint'
        const markerLabel = `${start ? 'Start' : end ? 'Ziel' : `Zwischenpunkt ${index + 1}`}, Routenpunkt ${index + 1}${straight ? ', eingehender Abschnitt: Gerade Linie' : ''}`
        const nodeKey = `${route.id}\u0000${node.id}`
        const marker = L.marker([node.coordinate[1], node.coordinate[0]], {
          opacity: route.visibility === 'muted' ? 0.5 : 1,
          alt: markerLabel,
          draggable:
            !routePropertiesOpen &&
            (toolMode === 'route' || toolMode === 'straight') &&
            route.editable &&
            active,
          interactive: active && toolMode !== 'measure',
          keyboard: active,
          icon: L.divIcon({
            className: `route-node-wrapper ${active ? 'active' : ''}`,
            html: `<span class="route-node ${positionClass}"><span class="route-node-symbol"></span><span class="route-node-number">${index + 1}</span></span>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16],
          }),
          title: `${start ? 'Start' : end ? 'Ziel' : `Zwischenpunkt ${index + 1}`} – Routenpunkt ${index + 1}`,
        }).addTo(map)
        if (straight) {
          marker.bindTooltip(
            '<span class="route-node-segment-label"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 15 15 5"/><circle cx="4" cy="16" r="2"/><circle cx="16" cy="4" r="2"/></svg>Gerade Linie</span>',
            { direction: 'auto', offset: [12, 0] },
          )
        }
        markersRef.current.push(marker)
        bindMarkerMenu(marker, active ? { routeId: route.id, nodeId: node.id } : undefined)
        if (!active) return
        routeNodeMarkers.set(nodeKey, { marker, routeId: route.id, nodeId: node.id })
        marker.on('click', (event: L.LeafletMouseEvent) => {
          if (routePropertiesOpen) return
          event.originalEvent.stopPropagation()
          if (suppressNextRouteClickRef.current) {
            suppressNextRouteClickRef.current = false
            return
          }
          const currentSelection = selectedNodeRef.current
          if (currentSelection?.routeId === route.id && currentSelection.nodeId === node.id) {
            clearRouteNodeFocus()
          } else {
            setSelectedNode({ routeId: route.id, nodeId: node.id })
          }
          setNotice(`Routenpunkt ${index + 1} ausgewählt.`)
        })
        const onFocus = () => {
          if (routePropertiesOpen || toolMode === 'measure') return
          focusedRouteNodeRef.current = nodeKey
          if (pointerDownRouteNodeRef.current === nodeKey) return
          setSelectedNode({ routeId: route.id, nodeId: node.id })
        }
        const markerElement = marker.getElement()
        markerElement?.setAttribute('aria-label', markerLabel)
        const onMouseDown = (event: MouseEvent) => {
          if (event.button !== 0) return
          pointerDownRouteNodeRef.current = nodeKey
        }
        markerElement?.addEventListener('mousedown', onMouseDown, true)
        markerElement?.addEventListener('focus', onFocus)
        marker.once('remove', () => {
          markerElement?.removeEventListener('mousedown', onMouseDown, true)
          markerElement?.removeEventListener('focus', onFocus)
        })
        bindDrag(marker, (coordinate) => move(route.id, node.id, coordinate))
      })
    })
    const routeVisibilities = getRouteVisibilities(routes)
    project.points.forEach((point) => {
      const visibility = getEffectivePoiVisibility(point, routeVisibilities)
      if (visibility === 'hidden') return
      const marker = L.marker([point.coordinate[1], point.coordinate[0]], {
        opacity: visibility === 'muted' ? 0.5 : 1,
        draggable: point.editable !== false && !routePropertiesOpen && toolMode !== 'measure' && toolMode !== 'pan',
        title: point.name,
        interactive: toolMode !== 'measure',
        keyboard: true,
        icon: createPoiMarkerIcon(point),
      }).addTo(map)
      poiMarkers.push({ point, marker })
      pointMarkers.set(point.id, marker)
      marker.getElement()?.classList.toggle('point-marker-selected', point.id === selectedPoiRef.current)
      bindMarkerMenu(marker)
      const element = marker.getElement()
      element?.setAttribute('aria-label', `POI ${point.name}`)
      const onKeyDown = (event: KeyboardEvent) => {
        if (routePropertiesOpen || toolMode === 'measure' || activeDragCleanupRef.current ||
            (event.key !== 'Enter' && event.key !== ' ')) return
        event.preventDefault()
        event.stopPropagation()
        const bounds = element?.getBoundingClientRect()
        if (bounds) {
          selectPoiFromMap(point.id)
          openPointEditor(point, false, bounds.right, bounds.bottom)
        }
      }
      element?.addEventListener('keydown', onKeyDown)
      marker.once('remove', () => element?.removeEventListener('keydown', onKeyDown))
      bindDrag(marker, (coordinate) => {
        if (point.coordinate[0] === coordinate[0] && point.coordinate[1] === coordinate[1]) return false
        const accepted = editProject(`POI „${point.name}“ verschoben`, (current) => ({
          ...current,
          points: current.points.map((item) => item.id === point.id ? { ...item, coordinate } : item),
        }))
        if (accepted) setNotice('POI verschoben.')
        return accepted
      })
      marker.on('click', (event: L.LeafletMouseEvent) => {
        if (routePropertiesOpen) return
        event.originalEvent.stopPropagation()
        if (suppressNextRouteClickRef.current) return
        selectPoiFromMap(point.id)
        openPointEditor(
          point,
          false,
          event.originalEvent.clientX,
          event.originalEvent.clientY,
        )
      })
      markersRef.current.push(marker)
    })
    const stopWatchingPoiLayout = watchPoiMarkerLayout(
      map,
      poiMarkers,
      routes.filter((route) => route.visibility !== 'hidden').map((route) => ({
        coordinates: getDisplayedRouteCoordinates(route),
        width: route.id === project.activeRouteId ? 6 : 5,
      })),
      poiPlacementsRef.current,
      (pointId) => pointId === selectedPoiRef.current,
    )
    return () => {
      stopWatchingPoiLayout()
      markerDragCleanups.forEach((cleanup) => cleanup())
      markersRef.current.forEach((marker) => marker.removeFrom(map))
      markersRef.current = []
      routeNodeMarkers.clear()
      pointMarkers.clear()
    }
  }, [map, project.activeRouteId, project.points, routes, routePropertiesOpen, toolMode, move, openPointEditor, selectPoiFromMap, setSelectedNode, bindMarkerMenu, setNotice, clearRouteNodeFocus, selectedNodeRef, focusedRouteNodeRef, pointerDownRouteNodeRef, activeDragCleanupRef, suppressNextRouteClickRef, suppressClickTimerRef, editProject, setDragging])

  useEffect(() => {
    const routeNodeMarkers = routeNodeMarkersRef.current
    routeNodeMarkers.forEach(({ marker, routeId, nodeId }) => {
      marker.getElement()?.querySelector('.route-node')?.classList.toggle(
        'selected',
        selectedNode?.routeId === routeId && selectedNode.nodeId === nodeId,
      )
    })
    if (!focusedRouteNodeRef.current) return
    const focusedMarker = routeNodeMarkers.get(focusedRouteNodeRef.current)?.marker
    if (focusedMarker) focusedMarker.getElement()?.focus()
    else focusedRouteNodeRef.current = null
  }, [selectedNode, project.activeRouteId, routes, project.points, focusedRouteNodeRef])

  return routeNodeMarkersRef
}
