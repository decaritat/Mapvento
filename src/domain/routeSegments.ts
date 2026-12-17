import { getRouteCoordinates, type Coordinate, type Route, type RouteNode } from './routeModel'
import type { RouteGeometry } from './routing'

export type RouteSegment = {
  key: string
  from: RouteNode
  to: RouteNode
  mode: 'routed' | 'straight'
}

export type SegmentResult = RouteGeometry & { error?: string }

export function routeSegments(route: Route): RouteSegment[] {
  return route.nodes.slice(1).map((to, index) => {
    const from = route.nodes[index]
    const mode = to.segmentMode ?? 'routed'
    return {
      from,
      to,
      mode,
      key: JSON.stringify([route.id, from.id, from.coordinate, to.id, to.coordinate, mode, mode === 'routed' ? route.type : null]),
    }
  })
}

export function withRoutingInputs(route: Route, nodes: RouteNode[], type = route.type): Route {
  const next: Route = {
    ...route, nodes, type,
    geometry: undefined, elevations: undefined, timestamps: undefined,
    routingState: 'idle', routingError: undefined, routingFailures: undefined,
  }
  if (route.routingSegments) {
    const keys = new Set(routeSegments(next).map((segment) => segment.key))
    next.routingSegments = route.routingSegments.filter((segment) => keys.has(segment.key))
    if (!next.routingSegments.length) next.routingSegments = undefined
  }
  return next
}

export function straightSegment(from: Coordinate, to: Coordinate): Coordinate[] {
  const maximumLatitude = 85.0511287798066
  const project = (latitude: number) => {
    const radians = Math.max(-maximumLatitude, Math.min(maximumLatitude, latitude)) * Math.PI / 180
    return Math.log(Math.tan(Math.PI / 4 + radians / 2))
  }
  const start = project(from[1])
  const end = project(to[1])
  return Array.from({ length: 13 }, (_, index): Coordinate => {
    if (index === 0) return from
    if (index === 12) return to
    const fraction = index / 12
    return [
      from[0] + (to[0] - from[0]) * fraction,
      (2 * Math.atan(Math.exp(start + (end - start) * fraction)) - Math.PI / 2) * 180 / Math.PI,
    ]
  })
}

export function fallbackSegment(route: Route, segment: RouteSegment): Coordinate[] {
  return getRouteCoordinates({ ...route, nodes: [segment.from, segment.to] })
}

export function combineSegments(segments: SegmentResult[]): RouteGeometry {
  const coordinates: Coordinate[] = []
  const hasElevations = segments.every((segment) => segment.elevations?.length === segment.coordinates.length)
  const elevations: number[] = []
  for (const segment of segments) {
    const previous = coordinates.at(-1)
    const first = segment.coordinates[0]
    const skip = previous && first && previous[0] === first[0] && previous[1] === first[1] ? 1 : 0
    coordinates.push(...segment.coordinates.slice(skip))
    if (hasElevations && segment.elevations) elevations.push(...segment.elevations.slice(skip))
  }
  return { coordinates, ...(hasElevations ? { elevations } : {}) }
}
