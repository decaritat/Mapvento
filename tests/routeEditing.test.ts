import { describe, expect, it } from 'vitest'
import { initialProject } from '../src/domain/project'
import { editRouteWaypoints, type WaypointEdit } from '../src/domain/routeEditing'
import type { Route } from '../src/domain/routeModel'
import { routeSegments } from '../src/domain/routeSegments'

const route: Route = {
  ...initialProject.routes[0],
  nodes: [
    { id: 'a', coordinate: [10, 50] },
    { id: 'b', coordinate: [11, 51] },
    { id: 'c', coordinate: [12, 52] },
  ],
}
const project = { ...initialProject, routes: [route], activeRouteId: route.id }
const edits: WaypointEdit[] = [
  { kind: 'append', nodeId: 'd', coordinate: [13, 53], mode: 'straight' },
  { kind: 'insert', nodeId: 'd', coordinate: [10.5, 50.5], neighbors: ['a', 'b'], mode: 'straight' },
  { kind: 'move', nodeId: 'a', coordinate: [9, 49] },
  { kind: 'delete', nodeId: 'a' },
  { kind: 'segmentMode', nodeId: 'b', mode: 'straight' },
]

describe('route waypoint editing', () => {
  it.each(edits)('applies $kind only to the current visible editable route', (edit) => {
    expect(editRouteWaypoints(project, route.id, edit).status).toBe('changed')
    expect(editRouteWaypoints({ ...project, activeRouteId: '' }, route.id, edit).status).toBe('unavailable')
    expect(editRouteWaypoints({
      ...project, routes: [{ ...route, visibility: 'hidden' }],
    }, route.id, edit).status).toBe('hidden')
    expect(editRouteWaypoints({
      ...project, routes: [{ ...route, editable: false }],
    }, route.id, edit).status).toBe('readOnly')
  })

  it.each<WaypointEdit>([
    { kind: 'insert', nodeId: 'd', coordinate: [10.5, 50.5], neighbors: ['a', 'c'], mode: 'routed' },
    { kind: 'move', nodeId: 'a', coordinate: [10, 50] },
    { kind: 'delete', nodeId: 'missing' },
    { kind: 'segmentMode', nodeId: 'b', mode: 'routed' },
    { kind: 'segmentMode', nodeId: 'a', mode: 'straight' },
  ])('does not edit for an invalid or unchanged $kind', (edit) => {
    expect(editRouteWaypoints(project, route.id, edit).status).toBe('unchanged')
  })

  it('inserts a straight connection and keeps the reusable routing result beyond the insertion', () => {
    const [first, second] = routeSegments(route)
    const retained = { key: second.key, coordinates: [[11, 51], [12, 52]] as [number, number][] }
    const cachedRoute: Route = {
      ...route,
      geometry: [[10, 50], [11, 51], [12, 52]],
      routingState: 'ready',
      routingSegments: [
        { key: first.key, coordinates: [[10, 50], [11, 51]] },
        retained,
      ],
    }
    const result = editRouteWaypoints({ ...project, routes: [cachedRoute] }, route.id, {
      kind: 'insert', nodeId: 'd', coordinate: [10.5, 50.5], neighbors: ['a', 'b'], mode: 'straight',
    })
    if (result.status !== 'changed') throw new Error('Insertion was rejected')
    expect(result.project.routes[0]).toMatchObject({
      nodes: [route.nodes[0], { id: 'd', coordinate: [10.5, 50.5], segmentMode: 'straight' }, ...route.nodes.slice(1)],
      geometry: undefined,
      routingState: 'idle',
      routingSegments: [retained],
    })
  })

  it('appends a start point without an incoming segment even in straight mode', () => {
    const result = editRouteWaypoints({ ...project, routes: [{ ...route, nodes: [] }] }, route.id, {
      kind: 'append', nodeId: 'start', coordinate: [10, 50], mode: 'straight',
    })
    if (result.status !== 'changed') throw new Error('Start point was rejected')
    expect(result.project.routes[0].nodes).toEqual([{ id: 'start', coordinate: [10, 50] }])
  })
})
