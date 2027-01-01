import { uid } from './uid'
import { routeSegments } from './routeSegments'
import type { ProjectFile, Route } from './routeModel'

function routeNameFamily(name: string): { base: string; number: number } {
  const match = /^(.*) \((\d+)\)$/.exec(name)
  if (!match) return { base: name, number: 1 }

  const number = Number(match[2])
  return Number.isSafeInteger(number) && number >= 1
    ? { base: match[1], number }
    : { base: name, number: 1 }
}

export function createRouteCopyNumbers(routes: readonly Route[]): Map<string, number> {
  const numbers = new Map<string, number>()
  for (const route of routes) {
    const family = routeNameFamily(route.name)
    numbers.set(family.base, Math.max(numbers.get(family.base) ?? 1, family.number))
  }
  return numbers
}

export function rememberRouteCopyName(name: string, numbers: Map<string, number>) {
  const family = routeNameFamily(name)
  numbers.set(family.base, Math.max(numbers.get(family.base) ?? 1, family.number))
}

export function routeCopyName(
  name: string,
  routes: readonly Route[],
  reservedNumbers?: ReadonlyMap<string, number>,
): string {
  const family = routeNameFamily(name)
  const nextNumber = routes.reduce((highest, route) => {
    const candidate = routeNameFamily(route.name)
    return candidate.base === family.base ? Math.max(highest, candidate.number) : highest
  }, Math.max(family.number, reservedNumbers?.get(family.base) ?? 1)) + 1

  return `${family.base} (${nextNumber})`
}

export function copyRoute(
  project: ProjectFile,
  routeId: string,
  createId = uid,
  reservedNumbers?: ReadonlyMap<string, number>,
): ProjectFile {
  const sourceIndex = project.routes.findIndex((route) => route.id === routeId)
  if (sourceIndex < 0) throw new Error(`Cannot copy missing route "${routeId}".`)

  const source = project.routes[sourceIndex]
  const route = structuredClone(source)
  const nodeIds = new Map(source.nodes.map((node) => [node.id, createId('node')]))
  const remapNodeId = (nodeId: string) => {
    const copyId = nodeIds.get(nodeId)
    if (!copyId) throw new Error(`Cannot copy route "${routeId}" with a reference to missing node "${nodeId}".`)
    return copyId
  }

  route.id = createId('route')
  route.name = routeCopyName(source.name, project.routes, reservedNumbers)
  route.nodes = route.nodes.map((node) => ({ ...node, id: remapNodeId(node.id) }))
  route.routingFailures = route.routingFailures?.map((failure) => ({
    ...failure,
    nodeId: remapNodeId(failure.nodeId),
  }))
  if (route.routingState === 'loading') route.routingState = 'idle'

  const sourceSegments = new Map(routeSegments(source).map((segment) => [segment.to.id, segment]))
  const copiedSegments = new Map(routeSegments(route).map((segment) => [segment.to.id, segment]))
  route.routingSegments = route.routingSegments?.flatMap((segment) => {
    const nodeId = nodeIds.get(segment.nodeId)
    const sourceSegment = sourceSegments.get(segment.nodeId)
    const copiedSegment = nodeId ? copiedSegments.get(nodeId) : undefined
    if (!nodeId || !sourceSegment || sourceSegment.key !== segment.key || !copiedSegment) return []
    return [{ ...segment, nodeId, key: copiedSegment.key }]
  })

  const routes = [...project.routes]
  routes.splice(sourceIndex + 1, 0, route)
  return {
    ...project,
    routes,
    points: project.points.map((point) => point.routeIds.includes(routeId)
      ? { ...point, routeIds: [...point.routeIds, route.id] }
      : point),
    activeRouteId: route.id,
  }
}
