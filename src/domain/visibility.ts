import type { MapPoint, Route } from './routeModel'

export const VISIBILITY_STATES = ['visible', 'muted', 'hidden'] as const
export type Visibility = typeof VISIBILITY_STATES[number]

export function nextVisibility(visibility: Visibility = 'visible'): Visibility {
  return VISIBILITY_STATES[(VISIBILITY_STATES.indexOf(visibility) + 1) % VISIBILITY_STATES.length]
}

export function getRouteVisibilities(routes: Route[]): ReadonlyMap<string, Visibility> {
  return new Map(routes.map((route) => [route.id, route.visibility ?? 'visible']))
}

export function getEffectivePoiVisibility(point: MapPoint, routes: ReadonlyMap<string, Visibility>): Visibility {
  const individual = point.visibility ?? 'visible'
  if (individual === 'hidden' || point.routeIds.length === 0) return individual

  let brightestTour: Visibility = 'hidden'
  for (const routeId of point.routeIds) {
    const visibility = routes.get(routeId)
    if (visibility === 'visible') return individual
    if (visibility === 'muted') brightestTour = 'muted'
  }
  return brightestTour
}
