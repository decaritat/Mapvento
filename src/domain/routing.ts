import type { Coordinate, RouteType } from './routeModel'

export type RouteGeometry = {
  coordinates: Coordinate[]
  elevations?: number[]
}

export type RoutingAdapter = (
  routeType: RouteType,
  coordinates: readonly Coordinate[],
  signal: AbortSignal,
) => Promise<RouteGeometry>
