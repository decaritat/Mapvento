import { hasRecordedElevations } from './elevation'
import { routeCopyName } from './routeCopy'
import { coordinateAtDistance, routeMetrics } from './routeMetrics'
import { distanceKm, getDisplayedRouteCoordinates, projectOntoRoute, type Coordinate, type ProjectFile, type Route } from './routeModel'
import { profileTimes } from './routeSection'
import { routeSegments } from './routeSegments'
import { uid } from './uid'

export type SplitOptions = { keep: boolean; assignment: 'auto' | 'first' | 'second' }

export function canSplitRoute(route: Route | undefined): route is Route {
  return Boolean(route?.editable && route.visibility !== 'hidden' && route.nodes.length >= 2 &&
    route.routingState !== 'loading' && route.routingState !== 'idle')
}

export function mapSplitDistance(route: Route, coordinate: Coordinate, distances: number[], nodeId?: string) {
  const geometry = getDisplayedRouteCoordinates(route)
  if (nodeId) {
    const index = route.nodes.findIndex((node) => node.id === nodeId)
    if (index === 0 || index === route.nodes.length - 1) return distances[index === 0 ? 0 : distances.length - 1]
    // Routing may snap an off-road waypoint onto a nearby path.
    if (index > 0 && geometry.length >= route.nodes.length) {
      coordinate = geometry[waypointIndices(route, geometry)[index]]
    }
  }
  return projectOntoRoute(geometry, distances, coordinate)
}

// The cached segment ends distinguish repeated visits to the same waypoint.
// Older projects without segments only have the ordered track to match against.
function waypointIndices(route: Route, geometry: Coordinate[]) {
  const cache = new Map(route.routingSegments?.map((item) => [item.key, item]))
  const indices = [0]
  let end = 0
  for (const segment of routeSegments(route)) {
    const cached = cache.get(segment.key)
    if (!cached) break
    const first = cached.coordinates[0]
    if (end && (geometry[end][0] !== first[0] || geometry[end][1] !== first[1])) end++
    end += cached.coordinates.length - 1
    if (end >= geometry.length) break
    indices.push(end)
  }
  if (indices.length === route.nodes.length && end === geometry.length - 1) return indices

  const matches = [0]
  for (let i = 1; i < route.nodes.length - 1; i++) {
    const last = geometry.length - (route.nodes.length - i)
    let best = matches[i - 1] + 1
    let minimum = Infinity
    for (let j = best; j <= last; j++) {
      const distance = distanceKm(route.nodes[i].coordinate, geometry[j])
      if (distance < minimum) {
        best = j
        minimum = distance
        if (!distance) break
      }
    }
    matches.push(best)
  }
  return [...matches, geometry.length - 1]
}

export function splitRoute(project: ProjectFile, distance: number, options: SplitOptions): ProjectFile {
  const index = project.routes.findIndex((item) => item.id === project.activeRouteId)
  const source = project.routes[index]
  if (!canSplitRoute(source)) throw new Error('Diese Route kann derzeit nicht getrennt werden.')
  const original = getDisplayedRouteCoordinates(source)
  const geometry = original.slice()
  const { distances, length, elevations: heights } = routeMetrics(source)
  if (!(distance > 0 && distance < length)) throw new Error('Wähle einen Trennpunkt zwischen Start und Ziel.')
  if (geometry.length < source.nodes.length) throw new Error('Die Wegpunkte passen nicht zum Routenverlauf.')
  const elevations = heights.slice()
  const recorded = hasRecordedElevations(source)
  const timestamps = source.timestamps?.slice()
  const cut = distances.findIndex((value) => value >= distance)
  const indices = waypointIndices(source, geometry)
  const times = profileTimes(source, distances)
  const fraction = (distance - distances[cut - 1]) / (distances[cut] - distances[cut - 1])
  const time = times && times[cut] >= times[cut - 1]
    ? times[cut - 1] + fraction * (times[cut] - times[cut - 1]) : NaN
  if (distances[cut] !== distance) {
    const point = coordinateAtDistance(geometry, distances, distance)
    if ((distances[cut - 1] === 0 && !distanceKm(geometry[cut - 1], point)) ||
        (distances[cut] === length && !distanceKm(point, geometry[cut]))) {
      throw new Error('Beide Teile müssen eine positive Länge haben.')
    }
    geometry.splice(cut, 0, point)
    elevations.splice(cut, 0, heights[cut - 1] + fraction * (heights[cut] - heights[cut - 1]))
    timestamps?.splice(cut, 0, null)
    for (let i = 0; i < indices.length; i++) if (indices[i] >= cut) indices[i]++
  }
  if (timestamps && !timestamps[cut] && Number.isFinite(time)) timestamps[cut] = new Date(time).toISOString()

  const boundaries = indices.map((position, i) => ({ position, node: source.nodes[i] }))
  const split = boundaries.findIndex(({ position }) => position >= cut)
  if (boundaries[split].position !== cut) {
    boundaries.splice(split, 0, { position: cut, node: boundaries[split].node })
  }
  const failures = new Map(source.routingFailures?.map(({ nodeId, message }) => [nodeId, message]))
  function part(number: number, start: number, end: number): Route {
    const name = `${source.name} (Teil ${number})`
    const entries = boundaries.slice(start, end + 1)
    const offset = entries[0].position
    const limit = boundaries[end].position + 1
    const route: Route = {
      ...source, id: uid('route'),
      name: project.routes.some((item) => item.name === name) ? routeCopyName(name, project.routes) : name,
      nodes: entries.map(({ position, node }, i) => ({
        id: uid('node'), coordinate: position === cut ? geometry[cut] : node.coordinate,
        segmentMode: i ? node.segmentMode : undefined,
      })),
      geometry: geometry.slice(offset, limit),
      elevations: elevations.slice(offset, limit),
      timestamps: timestamps?.slice(offset, limit),
      routingState: 'ready', routingError: undefined, routingFailures: undefined,
    }
    route.routingSegments = routeSegments(route).map(({ key, to }, i) => {
      const from = entries[i].position
      const next = entries[i + 1]
      const error = failures.get(next.node.id)
      if (error) {
        route.routingState = 'fallback'
        route.routingError ??= error
        route.routingFailures ??= []
        route.routingFailures.push({ nodeId: to.id, message: error })
      }
      return {
        key, nodeId: to.id, error, coordinates: geometry.slice(from, next.position + 1),
        elevations: recorded ? elevations.slice(from, next.position + 1) : undefined,
      }
    })
    return route
  }
  const first = part(1, 0, split)
  const second = part(2, split, boundaries.length - 1)
  const routes = project.routes.slice()
  routes.splice(index + (options.keep ? 1 : 0), options.keep ? 0 : 1, first, second)
  const points = project.points.map((point) => {
    if (!point.routeIds.includes(source.id)) return point
    const toFirst = options.assignment === 'auto'
      ? projectOntoRoute(original, distances, point.coordinate) <= distance + 1e-10
      : options.assignment === 'first'
    const ids = options.keep ? point.routeIds : point.routeIds.filter((id) => id !== source.id)
    return { ...point, routeIds: [...ids, toFirst ? first.id : second.id] }
  })
  return { ...project, routes, points, activeRouteId: first.id }
}
