import { describe, expect, it } from 'vitest'
import { initialProject, normalizeProject } from '../src/domain/project'
import { historyBudget, recordEdit, replay, startHistory } from '../src/domain/projectHistory'
import { routeMetrics } from '../src/domain/routeMetrics'
import type { Coordinate, ProjectFile, Route } from '../src/domain/routeModel'
import { combineSegments, routeSegments, withRoutingInputs } from '../src/domain/routeSegments'
import { mapSplitDistance, splitRoute } from '../src/domain/routeSplit'

const route: Route = {
  ...initialProject.routes[0], name: 'Tal', color: '#123456', showDistanceMarkers: true,
  nodes: [
    { id: 'a', coordinate: [0, 0] }, { id: 'b', coordinate: [2, 0], segmentMode: 'straight' },
    { id: 'c', coordinate: [0, 1] }, { id: 'd', coordinate: [2, 0] },
  ],
  routingState: 'ready',
  geometry: [[0, 0], [1, 0], [2, 0], [2, 1], [0, 1], [0, 0], [2, 0]],
  elevations: [0, 10, 20, 30, 40, 50, 60],
  timestamps: [0, 1, 2, 3, 4, 5, 6].map((hour) => new Date(hour * 3600000).toISOString()),
}
const other = { ...initialProject.routes[0], id: 'other', name: 'Tal (Teil 1)' }
const pois: Coordinate[] = [[0.2, -0.1], [0.5, -0.1], [1.7, -0.1], [0.2, 1.1], [0.2, 0]]
const project: ProjectFile = {
  ...initialProject, routes: [route, other],
  points: pois.map((coordinate, i) => ({
    id: `p${i}`, name: 'POI', description: '', source: 'poi', coordinate, routeIds: [route.id, other.id],
  })),
}
const auto = { keep: false, assignment: 'auto' } as const
const full = routeMetrics(route)
const cut = full.distances[1] / 2

describe('route split', () => {
  it('clips the displayed track, times, heights and incoming modes, including after reopening and replay', () => {
    const result = splitRoute(project, cut, auto)
    const [first, second] = normalizeProject(JSON.parse(JSON.stringify(result))).routes
    expect(result.activeRouteId).toBe(first.id)
    expect(first.name).toBe('Tal (Teil 1) (2)')
    expect(second).toMatchObject({ name: 'Tal (Teil 2)', color: route.color, showDistanceMarkers: true })
    expect(first.nodes.at(-1)?.coordinate).toEqual([0.5, 0])
    expect(second.nodes[0].coordinate).toEqual(first.nodes.at(-1)?.coordinate)
    expect(first.nodes[1].segmentMode).toBe('straight')
    expect(second.nodes[1].segmentMode).toBe('straight')
    expect(first.elevations).toEqual([0, 5])
    expect(second.elevations).toEqual([5, 10, 20, 30, 40, 50, 60])
    expect(first.timestamps?.at(-1)).toBe('1970-01-01T00:30:00.000Z')
    expect(second.timestamps?.[0]).toBe(first.timestamps?.at(-1))
    expect(routeMetrics(first).length + routeMetrics(second).length).toBeCloseTo(full.length)
    for (const part of [first, second]) {
      expect(combineSegments(part.routingSegments!).coordinates).toEqual(part.geometry)
      expect(part.routingSegments?.map((s) => s.key)).toEqual(routeSegments(part).map((s) => s.key))
    }
    const edited = withRoutingInputs(second, [...second.nodes, { id: 'new', coordinate: [3, 1] }])
    expect(edited.routingSegments).toEqual(second.routingSegments)
    const history = recordEdit(startHistory(project), result, 'Route trennen')!
    const undo = replay(history, 'undo')
    expect(undo.project).toEqual(project)
    expect(replay(undo, 'redo').project).toEqual(result)
  })

  it('projects off-track POIs on bends, preferring the earlier loop passage and part one at the cut', () => {
    expect(mapSplitDistance(route, [0.5, 0], full.distances)).toBeCloseTo(cut)
    const result = splitRoute(project, cut, auto)
    const [a, b] = result.routes
    expect(result.points.map((point) => point.routeIds)).toEqual(
      [a, a, b, b, a].map((target) => [other.id, target.id]),
    )
    const later = splitRoute(project, full.distances[5], auto)
    expect(later.routes[0].geometry).toEqual(route.geometry?.slice(0, 6))
    expect(later.routes[1].elevations).toEqual([50, 60])
  })

  it('reserves room for both parts before recording even a small undo', () => {
    const large = { ...project, routes: [{ ...route, gpxType: 'x'.repeat(historyBudget / 3) }, other] }
    const history = startHistory(large)
    expect(recordEdit(history, splitRoute(large, cut, auto), 'Route trennen')).toBeNull()
    expect(history.project).toBe(large)
    expect(history.past).toHaveLength(0)
  })

  it('uses the snapped waypoint on the track and rejects the actual end marker on a loop', () => {
    const snapped: Route = {
      ...route, nodes: route.nodes.map((node) => node.id === 'b' ? { ...node, coordinate: [1.95, 0.01] } : node),
    }
    expect(mapSplitDistance(snapped, snapped.nodes[1].coordinate, full.distances, 'b')).toBe(full.distances[2])
    expect(mapSplitDistance(snapped, [2, 0], full.distances, 'd')).toBe(full.length)
    expect(mapSplitDistance(snapped, [2, 0], full.distances)).toBe(full.distances[2])
  })

  it.each(['first', 'second'] as const)('keeps original assignments and assigns each POI once to %s', (assignment) => {
    const result = splitRoute(project, full.distances[2], { keep: true, assignment })
    const [original, first, second] = result.routes
    expect(original).toBe(route)
    expect(first.nodes).toHaveLength(2)
    expect(second.nodes).toHaveLength(3)
    expect(result.points).toHaveLength(project.points.length)
    for (const point of result.points) {
      expect(point.routeIds).toEqual([route.id, other.id, assignment === 'first' ? first.id : second.id])
    }
  })

  it('rejects endpoints and unavailable routes', () => {
    for (const edge of [0, full.length, NaN]) expect(() => splitRoute(project, edge, auto)).toThrow(/Start und Ziel/)
    for (const patch of [{ editable: false }, { visibility: 'hidden' }, { routingState: 'loading' }] as const) {
      expect(() => splitRoute({ ...project, routes: [{ ...route, ...patch }] }, cut, auto)).toThrow(/nicht getrennt/)
    }
  })
})
