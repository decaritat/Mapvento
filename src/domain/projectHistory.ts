import type { MapPoint, ProjectFile, Route } from './routeModel'

export const historyBudget = 32 * 1024 * 1024
const stepLimit = 100

type Replacement<T> = { index: number; remove: number; items: T[] }

function routeProperties(route: Route) {
  const { name, description, color, customColor, showDistanceMarkers, distanceMarkerMode, distanceMarkerStepKm } = route
  return { name, description, color, customColor, showDistanceMarkers, distanceMarkerMode, distanceMarkerStepKm }
}

type Change = {
  properties?: Pick<ProjectFile, 'name' | 'description'>
  routeProperties?: { index: number; values: ReturnType<typeof routeProperties> }
  routeOrder?: number[]
  routes?: Replacement<Route>
  points?: Replacement<MapPoint>
  previousRouteId: string
  preferredRouteId: string
}

type Step = { label: string; change: Change; bytes: number }
export type ProjectHistory = { project: ProjectFile; past: Step[]; future: Step[] }
export type HistoryDirection = 'undo' | 'redo'

export function startHistory(project: ProjectFile): ProjectHistory {
  return { project, past: [], future: [] }
}

// Edits keep the order and object identity of unaffected items. GPX appends a
// single contiguous block of waypoints, so it needs no per-waypoint commands.
function replacement<T>(current: T[], target: T[]): Replacement<T> | undefined {
  if (current === target) return
  let index = 0
  while (index < current.length && current[index] === target[index]) index++
  if (index === current.length && index === target.length) return
  let end = current.length
  let targetEnd = target.length
  while (end > index && targetEnd > index && current[end - 1] === target[targetEnd - 1]) {
    end--
    targetEnd--
  }
  return { index, remove: end - index, items: target.slice(index, targetEnd) }
}

function difference(current: ProjectFile, target: ProjectFile) {
  const change: Change = {
    previousRouteId: current.activeRouteId,
    preferredRouteId: target.activeRouteId,
  }
  if (current.name !== target.name || current.description !== target.description) {
    change.properties = { name: target.name, description: target.description }
  }
  const routes = replacement(current.routes, target.routes)
  if (routes) {
    const from = current.routes[routes.index]
    const to = routes.items[0]
    if (routes.remove === 1 && routes.items.length === 1 && from.id === to.id &&
        from.nodes === to.nodes && from.type === to.type) {
      // A later routing result belongs to both sides of a metadata edit.
      const values = routeProperties(to)
      if (JSON.stringify(routeProperties(from)) !== JSON.stringify(values)) {
        change.routeProperties = { index: routes.index, values }
      }
    } else if (routes.remove > 1 && routes.remove === routes.items.length) {
      // Replay positions against live routes, including later visibility and routing updates.
      const positions = new Map(current.routes.map((route, index) => [route, index]))
      if (routes.items.every((route) => positions.has(route))) {
        change.routeOrder = target.routes.map((route) => positions.get(route)!)
      } else {
        change.routes = routes
      }
    } else {
      change.routes = routes
    }
  }
  const points = replacement(current.points, target.points)
  if (points && !(points.remove === 1 && points.items.length === 1 &&
      JSON.stringify(current.points[points.index]) === JSON.stringify(points.items[0]))) {
    change.points = points
  }
  return change
}

function replace<T>(current: T[], edit: Replacement<T>) {
  return current.slice(0, edit.index).concat(edit.items, current.slice(edit.index + edit.remove))
}

export function remainingActiveRoute(routes: Route[], active: string, preferred: string) {
  if (routes.some((route) => route.id === active)) return active
  if (routes.some((route) => route.id === preferred)) return preferred
  return routes.find((route) => route.visibility !== 'hidden')?.id ?? ''
}

function apply(project: ProjectFile, change: Change, direction: HistoryDirection): ProjectFile {
  let routes = project.routes
  if (change.routeOrder) {
    routes = change.routeOrder.map((index) => project.routes[index])
  } else if (change.routeProperties) {
    const { index, values } = change.routeProperties
    routes = routes.map((route, i) => i === index ? { ...route, ...values } : route)
  } else if (change.routes) {
    const edit = change.routes
    routes = replace(routes, edit)
    if (edit.remove && edit.items.length && routes[edit.index].id === project.routes[edit.index].id) {
      routes[edit.index] = { ...routes[edit.index], visibility: project.routes[edit.index].visibility }
    }
  }
  let points = project.points
  if (change.points) {
    const visibility = new Map(project.points.map((point) => [point.id, point.visibility]))
    points = replace(points, change.points).map((point) => {
      const currentVisibility = visibility.get(point.id)
      if (point.visibility === currentVisibility || !visibility.has(point.id)) return point
      const { visibility: _, ...rest } = point
      return currentVisibility === undefined ? rest : { ...rest, visibility: currentVisibility }
    })
  }
  const preferredRouteWasAdded = direction === 'redo'
    && change.routes?.items.some((route) => route.id === change.preferredRouteId)
    && !project.routes.some((route) => route.id === change.preferredRouteId)
  return {
    ...project,
    ...change.properties,
    routes,
    points,
    activeRouteId: remainingActiveRoute(
      routes,
      preferredRouteWasAdded && project.activeRouteId === change.previousRouteId
        ? ''
        : project.activeRouteId,
      change.preferredRouteId,
    ),
  }
}

// Estimate retained data, not the serialized size of the entire project.
// Shared arrays are immutable; caching their size avoids walking long tracks
// repeatedly. Counting shared objects more than once errs on the safe side.
const arraySizes = new WeakMap<unknown[], number>()
function estimate(value: unknown): number {
  if (typeof value === 'string') return 16 + 2 * value.length
  if (!value || typeof value !== 'object') return 8
  if (Array.isArray(value)) {
    const cached = arraySizes.get(value)
    if (cached !== undefined) return cached
    let bytes = 32
    for (const item of value) {
      bytes += 8 + estimate(item)
      if (bytes > historyBudget) break
    }
    if (value.length > 2) arraySizes.set(value, bytes)
    return bytes
  }
  let bytes = 40
  for (const item of Object.values(value)) bytes += 8 + estimate(item)
  return bytes
}

function trim(project: ProjectFile, past: Step[], future: Step[], keepLastPast = true): ProjectHistory {
  let bytes = [...past, ...future].reduce((sum, step) => sum + step.bytes, 0)
  while (bytes > historyBudget || past.length + future.length > stepLimit) {
    // Never leave a gap between the current state and a reachable step.
    const oldest = past.length > (keepLastPast ? 1 : 0) || !future.length ? past.shift() : future.shift()
    if (!oldest) break
    bytes -= oldest.bytes
  }
  return { project, past, future }
}

export function recordEdit(history: ProjectHistory, project: ProjectFile, label: string): ProjectHistory | null {
  const change = difference(project, history.project)
  if (!change.properties && !change.routeProperties && !change.routeOrder && !change.routes && !change.points) return history
  // Reserve the larger side, including imports which are already in the live
  // project but must fit in redo after the first undo.
  const bytes = estimate(label) + Math.max(estimate(change), estimate(difference(history.project, project)))
  if (bytes > historyBudget) return null
  return trim(project, [...history.past, { label, change, bytes }], [])
}

export function replay(history: ProjectHistory, direction: HistoryDirection): ProjectHistory {
  const undo = direction === 'undo'
  const past = [...history.past]
  const future = [...history.future]
  const step = (undo ? past : future).pop()
  if (!step) return history
  const project = apply(history.project, step.change, direction)
  // Capture the actual outgoing state, including any completed routing/retry.
  const change = difference(project, history.project)
  let bytes = estimate(step.label) + estimate(change)
  if (bytes > historyBudget && change.routes) {
    change.routes.items = change.routes.items.map((route) => {
      if (!route.editable || !route.routingSegments || route.timestamps) return route
      return {
        ...route, geometry: undefined, elevations: undefined, routingSegments: undefined,
        routingState: 'idle', routingError: undefined, routingFailures: undefined,
      }
    })
    bytes = estimate(step.label) + estimate(change)
  }
  const inverse = { label: step.label, change, bytes: Math.max(bytes, step.bytes) }
  if (undo) future.push(inverse)
  else past.push(inverse)
  return trim(project, past, future, !undo)
}
