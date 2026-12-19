import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import L from 'leaflet'
import type { ToolMode } from '../../app/appTypes'
import { projectCoordinate } from '../../domain/mapCoordinates'
import type { Coordinate, ProjectFile, RouteNode } from '../../domain/routeModel'

export const routeLineDragPane = 'routeLineDrag'

type InsertionTarget = {
  projectGeneration: number
  routeId: string
  neighbors: [string, string]
}

type Props = {
  map: L.Map | null
  project: ProjectFile
  projectGeneration: number
  toolMode: ToolMode
  routePropertiesOpen: boolean
  setDragging: (dragging: boolean) => void
  activeDragCleanupRef: RefObject<(() => void) | null>
  suppressRouteClick: (waitForMouseUp?: boolean) => void
  insertNodeAtCoordinate: (routeId: string, coordinate: Coordinate, neighbors: [string, string]) => void
  clearRouteNodeFocus: () => void
}

type InsertionContext = Pick<Props, 'project' | 'projectGeneration' | 'toolMode' | 'routePropertiesOpen'>

function isValidTarget(target: InsertionTarget, context: InsertionContext) {
  if (
    context.projectGeneration !== target.projectGeneration ||
    context.project.activeRouteId !== target.routeId ||
    context.routePropertiesOpen ||
    (context.toolMode !== 'route' && context.toolMode !== 'straight')
  ) return false
  const route = context.project.routes.find((item) => item.id === target.routeId)
  return route?.editable === true && route.visibility !== 'hidden' && route.nodes.some((node, index) =>
    node.id === target.neighbors[1] && route.nodes[index - 1]?.id === target.neighbors[0],
  )
}

export function useRouteLineDrag({
  map, project, projectGeneration, toolMode, routePropertiesOpen, setDragging,
  activeDragCleanupRef, suppressRouteClick, insertNodeAtCoordinate, clearRouteNodeFocus,
}: Props) {
  const current = useRef({ project, projectGeneration, toolMode, routePropertiesOpen, insertNodeAtCoordinate, clearRouteNodeFocus })
  const active = useRef<{ target: InsertionTarget; cleanup: () => void } | null>(null)

  useLayoutEffect(() => {
    const context = { project, projectGeneration, toolMode, routePropertiesOpen, insertNodeAtCoordinate, clearRouteNodeFocus }
    const gesture = active.current
    const modeChanged = current.current.toolMode !== toolMode
    current.current = context
    if (gesture && (modeChanged || !isValidTarget(gesture.target, context))) {
      gesture.cleanup()
      suppressRouteClick(true)
    }
  }, [project, projectGeneration, toolMode, routePropertiesOpen, insertNodeAtCoordinate, clearRouteNodeFocus, suppressRouteClick])

  useLayoutEffect(() => () => active.current?.cleanup(), [map])

  return useCallback((event: L.LeafletMouseEvent, routeId: string, neighboringNodes: [RouteNode, RouteNode]) => {
    if (!map || activeDragCleanupRef.current) return
    const target: InsertionTarget = {
      projectGeneration: current.current.projectGeneration,
      routeId,
      neighbors: [neighboringNodes[0].id, neighboringNodes[1].id],
    }
    if (!isValidTarget(target, current.current)) return

    L.DomEvent.stopPropagation(event)
    const { clientX: startX, clientY: startY } = event.originalEvent
    const endpoints = neighboringNodes.map(({ coordinate: [lon, lat] }) => L.latLng(lat, lon))
    let moved = false
    let previewMarker: L.CircleMarker | null = null
    const previewGuides: L.Polyline[] = []
    const draggingWasEnabled = map.dragging.enabled()
    map.dragging.disable()

    const preventNativeDrag = (dragEvent: DragEvent) => dragEvent.preventDefault()
    const onDragMove = (moveEvent: MouseEvent) => {
      if (!moved && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) <= 5) return
      moved = true
      const rect = map.getContainer().getBoundingClientRect()
      const cursorPoint = map.containerPointToLatLng(L.point(moveEvent.clientX - rect.left, moveEvent.clientY - rect.top))
      if (previewMarker) {
        previewMarker.setLatLng(cursorPoint)
        previewGuides.forEach((guide, index) => guide.setLatLngs([cursorPoint, endpoints[index]]))
        return
      }
      previewMarker = L.circleMarker(cursorPoint, {
        pane: routeLineDragPane, color: '#ffffff', fillColor: '#000000', fillOpacity: 1,
        interactive: false, radius: 5, weight: 1,
      }).addTo(map)
      for (const endpoint of endpoints) {
        previewGuides.push(L.polyline([cursorPoint, endpoint], {
          pane: routeLineDragPane, color: '#000000', dashArray: '4 6', interactive: false, opacity: 0.9, weight: 2,
        }).addTo(map))
      }
    }
    const onMouseUp = (upEvent: MouseEvent) => {
      cleanup()
      if (!moved) return
      suppressRouteClick()
      const rect = map.getContainer().getBoundingClientRect()
      if (
        upEvent.clientX < rect.left || upEvent.clientX > rect.right ||
        upEvent.clientY < rect.top || upEvent.clientY > rect.bottom ||
        !isValidTarget(target, current.current)
      ) return
      const releasePoint = map.containerPointToLatLng(L.point(upEvent.clientX - rect.left, upEvent.clientY - rect.top))
      current.current.clearRouteNodeFocus()
      current.current.insertNodeAtCoordinate(target.routeId, projectCoordinate(releasePoint), target.neighbors)
    }
    const onBlur = () => {
      cleanup()
      suppressRouteClick(true)
    }
    const cleanup = () => {
      document.removeEventListener('mousemove', onDragMove)
      document.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('dragstart', preventNativeDrag)
      previewMarker?.removeFrom(map)
      previewGuides.forEach((guide) => guide.removeFrom(map))
      if (draggingWasEnabled) map.dragging.enable()
      active.current = null
      activeDragCleanupRef.current = null
      setDragging(false)
    }

    active.current = { target, cleanup }
    activeDragCleanupRef.current = cleanup
    setDragging(true)
    document.addEventListener('mousemove', onDragMove)
    document.addEventListener('mouseup', onMouseUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('dragstart', preventNativeDrag)
  }, [map, activeDragCleanupRef, setDragging, suppressRouteClick])
}
