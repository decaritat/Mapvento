import { describe, expect, it } from 'vitest'
import { initialProject, normalizeProject } from '../src/domain/project'
import { moveRoute } from '../src/domain/routeEditing'
import { historyBudget, recordEdit, replay, startHistory } from '../src/domain/projectHistory'
import { removePoiRouteAssignments, setPoiRouteAssignment } from '../src/domain/poiAssignments'
import type { MapPoint, ProjectFile, Route } from '../src/domain/routeModel'

const route: Route = {
  ...initialProject.routes[0],
  nodes: [{ id: 'a', coordinate: [8, 49] }, { id: 'b', coordinate: [9, 50] }],
  geometry: [[8, 49], [8.4, 49.4], [9, 50]],
  elevations: [100, 500, 200],
  timestamps: ['2026-01-01T00:00:00Z', null, '2026-01-01T03:00:00Z'],
  routingState: 'ready',
}
const other: Route = { ...initialProject.routes[0], id: 'other', name: 'B' }
const point: MapPoint = { id: 'p', name: 'Quelle', description: '', source: 'poi', coordinate: [8, 50], routeIds: [] }
const project: ProjectFile = { ...initialProject, routes: [route, other], points: [point] }

describe('project history', () => {
  it('reorders live routes without restoring stale routing data or losing redo on invalid moves', () => {
    const moved = recordEdit(startHistory(project), moveRoute(project, other.id, 0), 'reorder')!
    const ready: Route = { ...other, geometry: [[8, 49], [9, 50]], routingState: 'ready', visibility: 'hidden' }
    const undone = replay({ ...moved, project: { ...moved.project, routes: [ready, route] } }, 'undo')
    expect(undone.project.routes).toEqual([route, ready])
    for (const index of [-1, 0, 0.5, 2]) {
      expect(recordEdit(undone, moveRoute(undone.project, route.id, index), 'invalid')).toBe(undone)
    }
    expect(moveRoute(undone.project, 'missing', 1)).toBe(undone.project)
    expect(replay(undone, 'redo').project.routes).toEqual([ready, route])
  })

  it('undoes a deletion before a node change, preserving the current view and unrelated selection', () => {
    const moved: Route = {
      ...route, nodes: [route.nodes[0], { ...route.nodes[1], coordinate: [9, 51] }],
      geometry: undefined, timestamps: undefined, elevations: undefined, routingState: 'loading',
    }
    const edited = recordEdit(startHistory(project), { ...project, routes: [moved, other] }, 'move')!
    const deleted = recordEdit(edited, { ...project, activeRouteId: other.id, routes: [other] }, 'delete')!
    const restored = replay(deleted, 'undo')
    expect(restored.project.routes).toEqual([moved, other])
    const view: ProjectFile = {
      ...restored.project, routes: [{ ...moved, visibility: 'hidden' }, other], mapLayerId: 'opentopomap',
    }
    const original = replay({ ...restored, project: view }, 'undo')
    expect(original.project).toEqual({ ...view, routes: [{ ...route, visibility: 'hidden' }, other] })
    expect(replay(replay(original, 'redo'), 'redo').project).toEqual({ ...view, routes: [other] })
  })

  it('preserves a late routing result across metadata edits and replays it after a type change', () => {
    const changed: Route = { ...route, type: 'cycling', geometry: undefined, routingState: 'loading' }
    const cycling = recordEdit(startHistory(project), { ...project, routes: [changed, other] }, 'cycling')!
    const named = recordEdit(cycling, { ...project, routes: [{ ...changed, name: 'Rad' }, other] }, 'name')!
    const ready: Route = { ...changed, geometry: [[8, 49], [8.7, 49.9], [9, 50]], routingState: 'ready' }
    const unnamed = replay({ ...named, project: { ...project, routes: [{ ...ready, name: 'Rad' }, other] } }, 'undo')
    expect(unnamed.project.routes[0].geometry).toBe(ready.geometry)
    const original = replay(unnamed, 'undo')
    expect(original.project).toEqual(project)
    const redone = replay(replay(original, 'redo'), 'redo')
    expect(redone.project.routes[0]).toEqual({ ...ready, name: 'Rad' })
    expect(redone.project.routes[0].geometry).toBe(ready.geometry)
  })

  it('preserves redo for unchanged dialogs and branches only on real edits', () => {
    const removed = recordEdit(startHistory(project), { ...project, points: [] }, 'remove')!
    const undone = replay(removed, 'undo')
    const unchanged = recordEdit(undone, {
      ...project, points: [{ ...point, coordinate: [...point.coordinate] }], routes: [{ ...route }, other],
    }, 'unchanged')!
    expect(replay(unchanged, 'redo').project.points).toEqual([])
    const named = recordEdit(unchanged, { ...project, name: 'Tour', description: 'Wald' }, 'project')!
    expect(replay(named, 'redo')).toBe(named)
    expect(replay(named, 'undo').project).toEqual(project)
  })

  it('keeps hidden routes hidden without leaving a dangling selection when the active route disappears', () => {
    const hidden: Route = { ...other, visibility: 'hidden' }
    const before = { ...project, routes: [hidden], activeRouteId: '' }
    const created = recordEdit(startHistory(before), { ...project, routes: [hidden, route] }, 'new')!
    const undone = replay(created, 'undo')
    expect(undone.project).toEqual(before)
    expect(normalizeProject(undone.project).activeRouteId).toBe('')
    expect(replay(undone, 'redo').project.activeRouteId).toBe(route.id)
  })

  it('records POI route assignments and removes only the deleted route relationship', () => {
    const assigned = setPoiRouteAssignment(project, point.id, route.id, true)
    const shared = setPoiRouteAssignment(assigned, point.id, other.id, true)
    expect(setPoiRouteAssignment(shared, point.id, route.id, true)).toBe(shared)

    const history = recordEdit(startHistory(project), shared, 'assign')!
    const undone = replay(history, 'undo')
    expect(undone.project.points[0].routeIds).toEqual([])
    expect(replay(undone, 'redo').project.points[0].routeIds).toEqual([route.id, other.id])

    const unassigned = setPoiRouteAssignment(shared, point.id, route.id, false)
    expect(unassigned.points[0].routeIds).toEqual([other.id])
    const removal = recordEdit(startHistory(shared), unassigned, 'remove from tour')!
    expect(replay(removal, 'undo').project.points[0].routeIds).toEqual([route.id, other.id])
    expect(replay(replay(removal, 'undo'), 'redo').project.points[0].routeIds).toEqual([other.id])

    const afterRouteDeletion = removePoiRouteAssignments({
      ...shared,
      routes: [other],
      activeRouteId: other.id,
    }, route.id)
    expect(afterRouteDeletion.points[0]).toMatchObject({ id: point.id, routeIds: [other.id] })
    expect(afterRouteDeletion.points).toHaveLength(1)
    const deletion = recordEdit(startHistory(shared), afterRouteDeletion, 'delete route')!
    expect(replay(deletion, 'undo').project.points[0].routeIds).toEqual([route.id, other.id])
    expect(replay(replay(deletion, 'undo'), 'redo').project.points[0].routeIds).toEqual([other.id])
  })

  it('preserves POI visibility through undo and redo of content edits', () => {
    const edited = recordEdit(startHistory(project), {
      ...project, points: [{ ...point, name: 'Brunnen' }],
    }, 'rename')!
    const mutedPoint: MapPoint = { ...edited.project.points[0], visibility: 'muted' }
    const undone = replay({ ...edited, project: { ...edited.project, points: [mutedPoint] } }, 'undo')
    expect(undone.project.points[0]).toMatchObject({ name: 'Quelle', visibility: 'muted' })
    const hiddenPoint: MapPoint = { ...undone.project.points[0], visibility: 'hidden' }
    const redone = replay({ ...undone, project: { ...undone.project, points: [hiddenPoint] } }, 'redo')
    expect(redone.project.points[0]).toMatchObject({ name: 'Brunnen', visibility: 'hidden' })
  })

  it('retains the last 100 steps and enforces the byte limit on both sides of an edit', () => {
    let state = startHistory(project)
    for (let i = 1; i <= 105; i++) {
      state = recordEdit(state, { ...project, name: String(i) }, 'rename')!
    }
    for (let i = 0; i < 105; i++) state = replay(state, 'undo')
    expect(state.project.name).toBe('5')
    expect(state.future).toHaveLength(100)
    const large = 'x'.repeat(historyBudget / 3)
    state = recordEdit(state, { ...project, name: large }, 'large')!
    state = recordEdit(state, { ...project, name: 'small' }, 'small')!
    expect(replay(replay(state, 'undo'), 'undo').project.name).toBe(large)
    const huge = { ...project, points: [{ ...point, name: 'x'.repeat(historyBudget / 2) }] }
    expect(recordEdit(startHistory(project), huge, 'add')).toBeNull()
    expect(recordEdit(startHistory(huge), project, 'delete')).toBeNull()
  })

  it('discards only reproducible data when a late result alone exceeds the budget', () => {
    const pending: Route = { ...route, nodes: [...route.nodes], geometry: undefined, timestamps: undefined }
    const state = recordEdit(startHistory(project), { ...project, routes: [pending, other] }, 'edit')!
    const ready: Route = {
      ...pending, geometry: Array(600_000).fill([8, 49]), routingSegments: [], routingState: 'ready',
    }
    const undone = replay({ ...state, project: { ...project, routes: [ready, other] } }, 'undo')
    expect(undone.project.routes[0]).toEqual(route)
    expect(ready.geometry).toHaveLength(600_000)
    const restored = replay(undone, 'redo').project.routes[0]
    expect(restored.nodes).toEqual(pending.nodes)
    expect(restored.geometry).toBeUndefined()
    expect(restored.routingState).toBe('idle')
  })
})
