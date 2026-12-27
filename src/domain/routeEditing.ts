import type { Coordinate, ProjectFile, Route, RouteNode, RouteSegmentMode } from './routeModel'
import { withRoutingInputs } from './routeSegments'

export function moveRoute(project: ProjectFile, id: string, destination: number): ProjectFile {
  const from = project.routes.findIndex((route) => route.id === id)
  if (from < 0 || destination === from || !Number.isInteger(destination) ||
      destination < 0 || destination >= project.routes.length) return project
  const routes = project.routes.slice()
  routes.splice(from, 1)
  routes.splice(destination, 0, project.routes[from])
  return { ...project, routes }
}

type NewWaypoint = {
  nodeId: string
  coordinate: Coordinate
  mode: RouteSegmentMode
}

export type WaypointEdit =
  | ({ kind: 'append' } & NewWaypoint)
  | ({ kind: 'insert'; neighbors: readonly [string, string] } & NewWaypoint)
  | { kind: 'move'; nodeId: string; coordinate: Coordinate }
  | { kind: 'delete'; nodeId: string }
  | { kind: 'segmentMode'; nodeId: string; mode: RouteSegmentMode }

type Rejection = 'unavailable' | 'hidden' | 'readOnly'
type EditResult =
  | { status: Rejection | 'unchanged' }
  | { status: 'changed'; project: ProjectFile; routeName: string; firstWaypoint: boolean }

function editableRoute(project: ProjectFile, routeId: string | undefined): Route | Rejection {
  if (routeId !== project.activeRouteId) return 'unavailable'
  const route = project.routes.find((item) => item.id === routeId)
  if (!route) return 'unavailable'
  if (route.visibility === 'hidden') return 'hidden'
  if (!route.editable) return 'readOnly'
  return route
}

function insertionIndex(nodes: RouteNode[], [from, to]: readonly [string, string]) {
  return nodes.findIndex((node, index) => node.id === to && nodes[index - 1]?.id === from)
}

export function canInsertWaypoint(project: ProjectFile, routeId: string, neighbors: readonly [string, string]) {
  const route = editableRoute(project, routeId)
  return typeof route !== 'string' && insertionIndex(route.nodes, neighbors) >= 0
}

function editedNodes(nodes: RouteNode[], edit: WaypointEdit): RouteNode[] | undefined {
  const index = nodes.findIndex((node) => node.id === edit.nodeId)
  switch (edit.kind) {
    case 'append':
    case 'insert': {
      if (index >= 0) return
      const position = edit.kind === 'append' ? nodes.length : insertionIndex(nodes, edit.neighbors)
      if (position < 0) return
      const node: RouteNode = {
        id: edit.nodeId,
        coordinate: edit.coordinate,
        ...(position > 0 && edit.mode === 'straight' ? { segmentMode: 'straight' } : {}),
      }
      return [...nodes.slice(0, position), node, ...nodes.slice(position)]
    }
    case 'move': {
      if (index < 0) return
      const [oldLon, oldLat] = nodes[index].coordinate
      if (oldLon === edit.coordinate[0] && oldLat === edit.coordinate[1]) return
      return nodes.map((node, i) => i === index ? { ...node, coordinate: edit.coordinate } : node)
    }
    case 'delete':
      if (index < 0) return
      return nodes.filter((_, i) => i !== index)
    case 'segmentMode':
      if (index <= 0 || (nodes[index].segmentMode ?? 'routed') === edit.mode) return
      return nodes.map((node, i) => i === index ? { ...node, segmentMode: edit.mode } : node)
  }
}

export function editRouteWaypoints(project: ProjectFile, routeId: string | undefined, edit: WaypointEdit): EditResult {
  const route = editableRoute(project, routeId)
  if (typeof route === 'string') return { status: route }
  const nodes = editedNodes(route.nodes, edit)
  if (!nodes) return { status: 'unchanged' }
  const updated = withRoutingInputs(route, nodes)
  return {
    status: 'changed',
    project: { ...project, routes: project.routes.map((item) => item === route ? updated : item) },
    routeName: route.name,
    firstWaypoint: route.nodes.length === 0,
  }
}
