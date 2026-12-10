import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { MutableRefObject } from 'react'
import type { NodeContextMenu, NodeSelection, ToolMode } from '../../app/appTypes'
import { projectCoordinate } from '../../domain/mapCoordinates'
import { getDisplayedRouteCoordinates, type Coordinate, type MapPoint, type ProjectFile } from '../../domain/routeModel'
import { createPoiMarkerIcon, watchPoiMarkerLayout, type PoiMarkerEntry } from './poiMarkerLayout'
import { getPoiIcon } from './poiIcons'
import type { PoiPlacement } from './poiCollisionLayout'

type Props = {
  map: L.Map | null
  project: ProjectFile
  routePropertiesOpen: boolean
  toolMode: ToolMode
  selectedNode: NodeSelection | null
  selectedNodeRef: MutableRefObject<NodeSelection | null>
  focusedRouteNodeRef: MutableRefObject<string | null>
  pointerDownRouteNodeRef: MutableRefObject<string | null>
  setSelectedNode: (selection: NodeSelection | null) => void
  setContextMenu: (menu: NodeContextMenu | null) => void
  setNotice: (notice: string) => void
  updateNode: (routeId: string, nodeId: string, coordinate: Coordinate) => void
  openPointEditor: (point: MapPoint, isNew: boolean, clientX: number, clientY: number) => void
  clearRouteNodeFocus: () => void
  activeDragCleanupRef: MutableRefObject<(() => void) | null>
  suppressNextRouteClickRef: MutableRefObject<boolean>
}

export function useMapPointLayers({
  map,
  project,
  routePropertiesOpen,
  toolMode,
  selectedNode,
  selectedNodeRef,
  focusedRouteNodeRef,
  pointerDownRouteNodeRef,
  setSelectedNode,
  setContextMenu,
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

  useEffect(() => {
    if (!map) return
    const routeNodeMarkers = routeNodeMarkersRef.current
    const poiMarkers: PoiMarkerEntry[] = []
    markersRef.current.forEach((marker) => marker.removeFrom(map))
    markersRef.current = []
    routeNodeMarkers.clear()
    const markerDragCleanups: Array<() => void> = []
    project.routes.forEach((route) => {
      if (!route.editable || route.visibility === 'hidden') return
      const active = route.id === project.activeRouteId
      route.nodes.forEach((node, index) => {
        const start = index === 0
        const end = index === route.nodes.length - 1 && route.nodes.length > 1
        const positionClass = start ? 'start' : end ? 'end' : 'waypoint'
        const nodeKey = `${route.id}\u0000${node.id}`
        const marker = L.marker([node.coordinate[1], node.coordinate[0]], {
          opacity: route.visibility === 'muted' ? 0.5 : 1,
          alt: `${start ? 'Start' : end ? 'Ziel' : `Zwischenpunkt ${index + 1}`}, Routenpunkt ${index + 1}`,
          draggable:
            !routePropertiesOpen &&
            toolMode === 'route' &&
            route.editable &&
            active,
          interactive: active && toolMode !== 'measure',
          keyboard: active && toolMode !== 'measure',
          icon: L.divIcon({
            className: `route-node-wrapper ${active ? 'active' : ''}`,
            html: `<span class="route-node ${positionClass}"><span class="route-node-symbol"></span><span class="route-node-number">${index + 1}</span></span>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16],
          }),
          title: `${start ? 'Start' : end ? 'Ziel' : `Zwischenpunkt ${index + 1}`} – Routenpunkt ${index + 1}`,
        }).addTo(map)
        markersRef.current.push(marker)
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
          if (routePropertiesOpen) return
          focusedRouteNodeRef.current = nodeKey
          if (pointerDownRouteNodeRef.current === nodeKey) return
          setSelectedNode({ routeId: route.id, nodeId: node.id })
        }
        const markerElement = marker.getElement()
        let cancelDrag: (() => void) | null = null
        const clearDrag = () => {
          document.removeEventListener('mouseup', clearDrag)
          if (activeDragCleanupRef.current === cancelDrag) activeDragCleanupRef.current = null
          cancelDrag = null
        }
        const onMouseDown = (event: MouseEvent) => {
          if (event.button !== 0) return
          pointerDownRouteNodeRef.current = nodeKey
          if (event.shiftKey || !marker.dragging?.enabled() || activeDragCleanupRef.current) return
          const original = marker.getLatLng()
          cancelDrag = () => {
            marker.dragging?.disable()
            marker.setLatLng(original)
            marker.dragging?.enable()
            clearDrag()
          }
          activeDragCleanupRef.current = cancelDrag
          document.addEventListener('mouseup', clearDrag)
        }
        markerElement?.addEventListener('mousedown', onMouseDown, true)
        markerElement?.addEventListener('focus', onFocus)
        marker.once('remove', () => {
          markerElement?.removeEventListener('mousedown', onMouseDown, true)
          markerElement?.removeEventListener('focus', onFocus)
        })
        marker.on('contextmenu', (event: L.LeafletMouseEvent) => {
          if (routePropertiesOpen) return
          event.originalEvent.stopPropagation()
          setSelectedNode({ routeId: route.id, nodeId: node.id })
          setContextMenu({
            x: event.originalEvent.clientX,
            y: event.originalEvent.clientY,
            routeId: route.id,
            nodeId: node.id,
          })
        })
        marker.on('dragend', () => {
          clearDrag()
          const coordinate = marker.getLatLng()
          updateNode(route.id, node.id, projectCoordinate(coordinate))
        })
        markerDragCleanups.push(() => cancelDrag?.())
      })
    })
    project.points.forEach((point) => {
      const icon = getPoiIcon(point.icon)
      const marker = L.marker([point.coordinate[1], point.coordinate[0]], {
        interactive: toolMode !== 'measure',
        keyboard: toolMode !== 'measure',
        icon: createPoiMarkerIcon(point),
      }).addTo(map)
      poiMarkers.push({ point, marker })
      marker.on('click', (event: L.LeafletMouseEvent) => {
        if (routePropertiesOpen) return
        event.originalEvent.stopPropagation()
        openPointEditor(
          { ...point, icon: icon.id },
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
      project.routes.filter((route) => route.visibility !== 'hidden').map((route) => ({
        coordinates: getDisplayedRouteCoordinates(route),
        width: route.id === project.activeRouteId ? 6 : 5,
      })),
      poiPlacementsRef.current,
    )
    return () => {
      stopWatchingPoiLayout()
      markerDragCleanups.forEach((cleanup) => cleanup())
      markersRef.current.forEach((marker) => marker.removeFrom(map))
      markersRef.current = []
      routeNodeMarkers.clear()
    }
  }, [map, project.activeRouteId, project.points, project.routes, routePropertiesOpen, toolMode, updateNode, openPointEditor, setSelectedNode, setContextMenu, setNotice, clearRouteNodeFocus, selectedNodeRef, focusedRouteNodeRef, pointerDownRouteNodeRef, activeDragCleanupRef, suppressNextRouteClickRef])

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
  }, [selectedNode, project.activeRouteId, project.routes, project.points, focusedRouteNodeRef])

  return routeNodeMarkersRef
}
