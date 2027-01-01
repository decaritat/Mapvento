import { describe, expect, it } from 'vitest'
import { initialProject } from '../src/domain/project'
import {
  copyRoute,
  createRouteCopyNumbers,
  rememberRouteCopyName,
  routeCopyName,
} from '../src/domain/routeCopy'
import { recordEdit, replay, startHistory } from '../src/domain/projectHistory'
import { routeSegments } from '../src/domain/routeSegments'
import type { MapPoint, ProjectFile, Route } from '../src/domain/routeModel'

const sourceRoute: Route = {
  ...initialProject.routes[0],
  id: 'route-source',
  name: 'Weinsteig',
  description: 'Originalbeschreibung',
  type: 'hiking',
  color: '#123456',
  editable: false,
  nodes: [
    { id: 'node-start', coordinate: [8, 49] },
    { id: 'node-finish', coordinate: [9, 50], segmentMode: 'straight' },
  ],
  geometry: [[8, 49], [8.5, 49.5], [9, 50]],
  elevations: [100, 300, 200],
  timestamps: ['2026-01-01T00:00:00Z', null, '2026-01-01T01:00:00Z'],
  showDistanceMarkers: true,
  distanceMarkerMode: 'manual',
  distanceMarkerStepKm: 5,
  routingState: 'ready',
}

const sharedPoi: MapPoint = {
  id: 'poi-shared',
  name: 'Quelle',
  description: 'Am Weg',
  coordinate: [8.5, 49.5],
  source: 'poi',
  routeIds: [sourceRoute.id, 'route-other'],
  icon: 'water',
}

const project: ProjectFile = {
  ...initialProject,
  routes: [sourceRoute, { ...sourceRoute, id: 'route-other', name: 'Nachbartour' }],
  points: [sharedPoi],
  activeRouteId: sourceRoute.id,
}

function idFactory() {
  let route = 0
  let node = 0
  return (prefix: string) => `${prefix}-copy-${prefix === 'route' ? ++route : ++node}`
}

describe('route copy', () => {
  it('names copies after the highest currently used number in the route family', () => {
    const routes = [
      { ...sourceRoute, name: 'Route' },
      { ...sourceRoute, id: 'route-2', name: 'Route (2)' },
      { ...sourceRoute, id: 'route-4', name: 'Route (4)' },
    ]

    expect(routeCopyName('Route', routes)).toBe('Route (5)')
    expect(routeCopyName('Route (2)', routes)).toBe('Route (5)')
    expect(routeCopyName('Tour', routes)).toBe('Tour (2)')
    expect(routeCopyName('Route', routes.filter((route) => route.name !== 'Route (4)'))).toBe('Route (3)')
  })

  it('reserves assigned numbers until the project is reopened', () => {
    const numbers = createRouteCopyNumbers(project.routes)
    const copiedProject = copyRoute(project, sourceRoute.id, idFactory(), numbers)
    const copiedName = copiedProject.routes[1].name
    rememberRouteCopyName(copiedName, numbers)

    expect(routeCopyName(sourceRoute.name, project.routes, numbers)).toBe('Weinsteig (3)')
    expect(routeCopyName(sourceRoute.name, project.routes, createRouteCopyNumbers(project.routes)))
      .toBe('Weinsteig (2)')
  })

  it('copies route data and regenerates route, node, and cache references without changing the original', () => {
    const routeWithCache: Route = {
      ...sourceRoute,
      routingFailures: [{ nodeId: 'node-finish', message: 'Kein Weg gefunden' }],
      routingState: 'loading',
      routingSegments: [{
        nodeId: 'node-finish',
        key: routeSegments(sourceRoute)[0].key,
        coordinates: [[8, 49], [9, 50]],
        elevations: [100, 200],
      }],
    }
    const before = structuredClone({ ...project, routes: [routeWithCache, project.routes[1]] })
    const copiedProject = copyRoute(before, sourceRoute.id, idFactory())
    const copy = copiedProject.routes.find((route) => route.id !== sourceRoute.id && route.id !== 'route-other')!
    const expected = structuredClone(routeWithCache)
    expected.id = copy.id
    expected.name = 'Weinsteig (2)'
    expected.nodes = expected.nodes.map((node, index) => ({ ...node, id: copy.nodes[index].id }))
    expected.routingFailures = expected.routingFailures?.map((failure) => ({
      ...failure,
      nodeId: copy.nodes[1].id,
    }))
    expected.routingState = 'idle'
    expected.routingSegments = expected.routingSegments?.map((segment) => ({
      ...segment,
      nodeId: copy.nodes[1].id,
      key: routeSegments(copy)[0].key,
    }))

    expect(copy).toEqual(expected)
    expect(copy.id).not.toBe(routeWithCache.id)
    expect(copy.nodes.map((node) => node.id)).not.toEqual(routeWithCache.nodes.map((node) => node.id))
    expect(copy.editable).toBe(false)
    expect(copy.nodes[0]).not.toBe(routeWithCache.nodes[0])
    expect(copy.geometry?.[0]).not.toBe(routeWithCache.geometry?.[0])
    expect(copiedProject.routes).toEqual([routeWithCache, copy, project.routes[1]])
    expect(copiedProject.activeRouteId).toBe(copy.id)
    expect(before).toEqual({ ...project, routes: [routeWithCache, project.routes[1]] })
  })

  it('reuses assigned POIs and adds the copy without removing existing route assignments', () => {
    const copiedProject = copyRoute(project, sourceRoute.id, idFactory())
    const copy = copiedProject.routes[1]
    const copiedPoi = copiedProject.points[0]

    expect(copiedPoi.id).toBe(sharedPoi.id)
    expect(copiedPoi).toMatchObject({
      name: sharedPoi.name,
      description: sharedPoi.description,
      coordinate: sharedPoi.coordinate,
      icon: sharedPoi.icon,
      routeIds: [sourceRoute.id, 'route-other', copy.id],
    })
    expect(copiedProject.points).toHaveLength(1)
    expect(copiedProject.points[0]).not.toBe(sharedPoi)
    expect(sharedPoi.routeIds).toEqual([sourceRoute.id, 'route-other'])
  })

  it('records a copy as one undoable project edit and restores its selection on redo', () => {
    const copiedProject = copyRoute(project, sourceRoute.id, idFactory())
    const history = recordEdit(startHistory(project), copiedProject, 'Route kopiert')!
    const undone = replay(history, 'undo')

    expect(undone.project).toEqual(project)
    expect(replay(undone, 'redo').project).toEqual(copiedProject)
    const otherRouteSelected = {
      ...undone,
      project: { ...undone.project, activeRouteId: 'route-other' },
    }
    expect(replay(otherRouteSelected, 'redo').project.activeRouteId).toBe('route-other')
  })
})
