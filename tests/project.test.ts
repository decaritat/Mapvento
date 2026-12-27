import { describe, expect, it, vi } from 'vitest'
import { parseGpx } from '../src/domain/gpx'
import { DEFAULT_LAYER_ID, layers, overlayLayers } from '../src/domain/mapLayers'
import { initialProject, normalizeProject } from '../src/domain/project'
import { POI_ICON_IDS } from '../src/domain/poiIconIds'

const route = {
  ...initialProject.routes[0],
  nodes: [
    { id: 'node-1', coordinate: [13, 52] },
    { id: 'node-2', coordinate: [14, 53] },
  ],
  geometry: [[13, 52], [14, 53]],
  elevations: [10, 20],
  timestamps: ['2025-05-01T10:00:00Z', null],
}

const point = {
  id: 'point-1',
  name: 'Gipfel',
  description: '',
  coordinate: [13, 52],
  source: 'poi',
  routeIds: [],
  editable: false,
  icon: 'summit',
}

const project = { ...initialProject, routes: [route], points: [point] }
const roundTrip = (value: unknown) => JSON.parse(JSON.stringify(value))

describe('project validation', () => {
  it('starts a new project with one empty editable route', () => {
    expect(initialProject.routes).toHaveLength(1)
    expect(initialProject.routes[0]).toMatchObject({
      id: initialProject.activeRouteId,
      type: 'hiking',
      editable: true,
      nodes: [],
    })
    expect(initialProject.routes[0].color).toBeUndefined()
    expect(roundTrip(normalizeProject(roundTrip(initialProject)))).toEqual(initialProject)
  })

  it('preserves valid project, route, geometry, GPX, point and layer data', () => {
    const saved = {
      ...project,
      name: 'Meine Tour',
      mapLayerId: 'opentopomap',
      routes: [{
        ...route,
        editable: false,
        gpxType: 'cycling',
        type: 'cycling',
        color: '#123456',
        customColor: '#123456',
        routingState: 'ready',
        routingError: '',
        showDistanceMarkers: true,
        distanceMarkerMode: 'manual',
        distanceMarkerStepKm: 0.5,
      }],
    }
    expect(roundTrip(normalizeProject(roundTrip(saved)))).toEqual(saved)
  })

  it('preserves every registered POI icon ID and rejects unknown IDs', () => {
    const iconIds = Object.values(POI_ICON_IDS)
    const points = iconIds.map((icon, index) => ({ ...point, id: `point-${index}`, icon }))

    expect(normalizeProject({ ...project, points }).points.map(({ icon }) => icon)).toEqual(iconIds)
    expect(() => normalizeProject({
      ...project,
      points: [{ ...point, icon: 'unrecognized' }],
    })).toThrow('enthält ein unbekanntes POI-Symbol')
  })

  it('round-trips an OSM reference and rejects malformed references', () => {
    const referencedPoint = { ...point, osmReference: { type: 'relation', id: 987654 } }
    expect(normalizeProject({ ...project, points: [referencedPoint] }).points[0].osmReference)
      .toEqual(referencedPoint.osmReference)
    for (const osmReference of [
      null,
      { type: 'area', id: 1 },
      { type: 'node', id: 0 },
      { type: 'way', id: Number.MAX_SAFE_INTEGER + 1 },
      { type: 'node', id: '1' },
    ]) {
      expect(() => normalizeProject({ ...project, points: [{ ...point, osmReference }] }))
        .toThrow('Ungültiges Projekt')
    }
  })

  it.each(layers.filter((layer) => !layer.requiresKey))('preserves the registered layer $id', ({ id }) => {
    expect(normalizeProject({ ...project, mapLayerId: id }).mapLayerId).toBe(id)
  })

  it('round-trips optional overlay selections and migrates older version 1 projects', () => {
    const saved = { ...project, mapOverlayIds: overlayLayers.map((layer) => layer.id) }
    expect(roundTrip(normalizeProject(roundTrip(saved)))).toEqual(roundTrip(saved))
    const migrated = normalizeProject({
      ...project,
      version: 3,
      points: [{ ...point, routeIds: [route.id] }],
    })
    expect(migrated.routes).toHaveLength(1)
    expect(migrated.points[0]).toMatchObject({
      id: point.id,
      name: point.name,
      coordinate: point.coordinate,
      routeIds: [],
    })
    expect(normalizeProject({ ...project, version: 1 }).mapOverlayIds).toBeUndefined()
    expect(normalizeProject({ ...project, mapOverlayIds: [] }).mapOverlayIds).toEqual([])
  })

  it('migrates version 1 and round-trips valid route visibility modes', () => {
    const old = { ...project, version: 1 }
    expect(normalizeProject(old)).toMatchObject({ version: 7, routes: [{ id: route.id }] })
    expect(normalizeProject(old).routes[0].visibility).toBeUndefined()
    for (const visibility of ['visible', 'muted', 'hidden']) {
      expect(normalizeProject({ ...project, routes: [{ ...route, visibility }] }).routes[0].visibility)
        .toBe(visibility)
    }
    expect(() => normalizeProject({ ...project, routes: [{ ...route, visibility: 'unknown' }] }))
      .toThrow('visibility')
  })

  it.each([
    { version: 4, hidden: undefined, expected: undefined },
    { version: 5, hidden: undefined, expected: undefined },
    { version: 5, hidden: false, expected: undefined },
    { version: 5, hidden: true, expected: 'hidden' },
  ])('migrates v$version POIs with hidden=$hidden without changing their assignments', ({ version, hidden, expected }) => {
    const routes = [{ ...route, visibility: 'muted' }]
    const restored = normalizeProject({ ...project, version, routes, points: [{ ...point, routeIds: [route.id], hidden }] })
    expect(restored.version).toBe(7)
    expect(restored.routes[0].visibility).toBe('muted')
    expect(restored.points[0].routeIds).toEqual([route.id])
    expect(restored.points[0].visibility).toBe(expected)
    expect(restored.points[0]).not.toHaveProperty('hidden')
  })

  it('round-trips all POI visibility states and rejects invalid current and legacy states', () => {
    const saved = {
      ...project,
      points: ['visible', 'muted', 'hidden'].map((visibility) => ({
        ...point, id: visibility, routeIds: [route.id], visibility,
      })),
    }
    expect(roundTrip(normalizeProject(roundTrip(saved)))).toEqual(saved)
    expect(() => normalizeProject({ ...project, points: [{ ...point, visibility: 'dim' }] }))
      .toThrow('points[0].visibility')
    expect(() => normalizeProject({ ...project, version: 5, points: [{ ...point, hidden: 'yes' }] }))
      .toThrow('points[0].hidden')
  })

  it('migrates older projects and preserves valid segment modes', () => {
    for (const version of [1, 2]) {
      const restored = normalizeProject({
        ...project,
        version,
        routes: [{ ...route, nodes: [route.nodes[0], { ...route.nodes[1], segmentMode: 'straight' }] }],
      })
      expect(restored.version).toBe(7)
      expect(restored.routes[0].nodes[1].segmentMode).toBeUndefined()
    }

    const saved = {
      ...project,
      routes: [{
        ...route,
        nodes: [route.nodes[0], { ...route.nodes[1], segmentMode: 'straight' }],
      }],
    }
    expect(roundTrip(normalizeProject(roundTrip(saved)))).toEqual(saved)
    expect(() => normalizeProject({
      ...project,
      routes: [{ ...route, nodes: [route.nodes[0], { ...route.nodes[1], segmentMode: 'unknown' }] }],
    })).toThrow('segmentMode')
  })

  it('validates persisted segment results and failures', () => {
    const segment = { nodeId: 'node-2', key: 'segment-key', coordinates: [[13, 52], [14, 53]], elevations: [10, 20] }
    const saved = {
      ...project,
      routes: [{
        ...route,
        routingSegments: [segment],
        routingFailures: [{ nodeId: 'node-2', message: 'BRouter nicht erreichbar' }],
      }],
    }
    expect(roundTrip(normalizeProject(roundTrip(saved)))).toEqual(saved)
    expect(() => normalizeProject({
      ...saved, routes: [{ ...saved.routes[0], routingSegments: [{ ...segment, elevations: [10] }] }],
    })).toThrow('routingSegments')
    expect(() => normalizeProject({
      ...saved, routes: [{ ...saved.routes[0], routingSegments: [segment, segment] }],
    })).toThrow('routingSegments')
    expect(() => normalizeProject({
      ...saved, routes: [{ ...saved.routes[0], routingFailures: [{ nodeId: 'missing', message: 'Fehler' }] }],
    })).toThrow('routingFailures')
    expect(() => normalizeProject({
      ...saved, routes: [{ ...saved.routes[0], routingFailures: [
        { nodeId: 'node-2', message: 'Fehler' },
        { nodeId: 'node-2', message: 'Fehler' },
      ] }],
    })).toThrow('routingFailures')
  })

  it('rejects malformed or duplicate overlays and reports unavailable providers', () => {
    for (const mapOverlayIds of [null, 'waymarked-hiking', [null], [''], Array(1), ['waymarked-hiking', 'waymarked-hiking']]) {
      expect(() => normalizeProject({ ...project, mapOverlayIds })).toThrow('Ungültiges Projekt')
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const notice = vi.fn()
    try {
      expect(normalizeProject({ ...project, mapOverlayIds: ['retired', 'waymarked-hiking'] }, notice).mapOverlayIds)
        .toEqual(['waymarked-hiking'])
      expect(notice).toHaveBeenCalledWith(expect.stringContaining('Karten-Overlays'))
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('retired'))
    } finally {
      warn.mockRestore()
    }
  })

  it('falls back to the default layer for an unknown layer without losing project data', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onLayerFallback = vi.fn()
    try {
      const saved = { ...project, mapLayerId: 'retired-layer' }
      expect(roundTrip(normalizeProject(saved, onLayerFallback))).toEqual(roundTrip({ ...saved, mapLayerId: DEFAULT_LAYER_ID }))
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('retired-layer'))
      expect(onLayerFallback).toHaveBeenCalledWith(expect.stringContaining('OpenStreetMap Carto'))
      expect(() => normalizeProject({ ...saved, name: null }, onLayerFallback)).toThrow('Ungültiges Projekt')
      expect(onLayerFallback).toHaveBeenCalledOnce()
    } finally {
      warn.mockRestore()
    }
  })

  it('does not restore registered layers requiring an API key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    layers.push({ ...layers[0], id: 'keyed-layer', requiresKey: true })
    try {
      expect(normalizeProject({ ...project, mapLayerId: 'keyed-layer' }).mapLayerId).toBe(DEFAULT_LAYER_ID)
    } finally {
      layers.pop()
      warn.mockRestore()
    }
  })

  it('accepts empty projects and the optional fields omitted by the application', () => {
    const empty = { ...initialProject, routes: [], activeRouteId: '' }
    expect(roundTrip(normalizeProject(empty))).toEqual(empty)
    const minimalRoute = { id: 'route-1', name: '', description: '', type: 'hiking', editable: true, nodes: [] }
    const minimalPoint = { id: 'point-1', name: '', description: '', coordinate: [-180, 90], source: 'manual', routeIds: [] }
    const saved = { ...initialProject, routes: [minimalRoute], points: [minimalPoint] }
    expect(roundTrip(normalizeProject(saved))).toEqual(saved)
  })

  it('round-trips an actual imported GPX route and waypoints', () => {
    const imported = parseGpx(
      '<gpx><wpt lat="52.5" lon="13.4"><name>Gipfel</name></wpt><trk><trkseg><trkpt lat="52.5" lon="13.4"><ele>100</ele><time>2025-05-01T10:00:00Z</time></trkpt><trkpt lat="52.6" lon="13.5"><ele>200</ele></trkpt></trkseg></trk></gpx>',
    )
    expect(imported).not.toBeNull()
    const saved = {
      ...initialProject,
      routes: imported!.routes,
      points: imported!.waypoints,
      activeRouteId: imported!.routes[0].id,
    }
    expect(roundTrip(normalizeProject(roundTrip(saved)))).toEqual(roundTrip(saved))
  })

  it('migrates legacy imports without inventing original track data', () => {
    const legacy = normalizeProject({ ...project, version: 6, routes: [{ ...route, editable: false }] })
    expect(legacy.version).toBe(7)
    expect(legacy.routes[0]).toMatchObject({ editable: false, geometry: route.geometry })
    expect(legacy.routes[0]).not.toHaveProperty('originalGpxTrack')
  })

  it.each([
    '<trk><broken></trk>',
    '<trk><trkseg><trkpt lat="91" lon="13"/></trkseg></trk>',
    '<trk><trkseg><trkpt lat="52" lon="13"/><trkpt lat="54" lon="14"/></trkseg></trk>',
    1,
  ])('rejects invalid or mismatched original GPX track data: %s', (originalGpxTrack) => {
    expect(() => normalizeProject({ ...project, routes: [{ ...route, editable: false, originalGpxTrack }] }))
      .toThrow('routes[0].originalGpxTrack')
  })

  it('retains the existing 180-character project and route description limit', () => {
    const saved = { ...project, description: 'p'.repeat(200), routes: [{ ...route, description: 'r'.repeat(200) }] }
    const restored = normalizeProject(saved)
    expect(restored.description).toHaveLength(180)
    expect(restored.routes[0].description).toHaveLength(180)
  })

  it.each([
    null,
    'project',
    [],
    { ...project, version: 8 },
    { ...project, version: '1' },
    { ...project, version: undefined },
    { ...project, name: null },
    { ...project, description: undefined },
    { ...project, routes: {} },
    { ...project, points: null },
    { ...project, mapLayerId: undefined },
    { ...project, mapLayerId: null },
    { ...project, activeRouteId: 'missing' },
    { ...project, activeRouteId: '' },
    { ...project, routes: [], activeRouteId: 'route-1' },
    { ...project, routes: [route, route] },
    { ...project, points: [point, point] },
    { ...project, points: [{ ...point, routeIds: ['missing-route'] }] },
    { ...project, points: [{ ...point, routeIds: ['route-1', 'route-1'] }] },
    { ...project, points: [{ ...point, routeIds: undefined }] },
  ])('rejects invalid project structure or references: %#', (invalid) => {
    expect(() => normalizeProject(invalid)).toThrow('Ungültiges Projekt')
  })

  it.each([
    null, 'route', 1, [], {},
    { ...route, id: '' },
    { ...route, id: 1 },
    { ...route, name: null },
    { ...route, description: undefined },
    { ...route, type: 'driving' },
    { ...route, editable: 'true' },
    { ...route, nodes: null },
    { ...route, nodes: ['node'] },
    { ...route, nodes: [{ id: '', coordinate: [0, 0] }] },
    { ...route, nodes: [route.nodes[0], route.nodes[0]] },
    { ...route, geometry: 'line' },
    { ...route, geometry: [] },
    { ...route, geometry: [[13, 52], 'invalid'] },
    { ...route, elevations: [1] },
    { ...route, elevations: [1, null] },
    { ...route, elevations: [1, Infinity] },
    { ...route, timestamps: ['2025-05-01T10:00:00Z'] },
    { ...route, timestamps: ['invalid', null] },
    { ...route, timestamps: [1, null] },
    { ...route, routingState: 'broken' },
    { ...route, routingError: false },
    { ...route, gpxType: 1 },
    { ...route, color: null },
    { ...route, customColor: 12 },
    { ...route, showDistanceMarkers: 1 },
    { ...route, distanceMarkerMode: 'fixed' },
    { ...route, distanceMarkerStepKm: NaN },
  ])('rejects invalid routes and optional route data: %#', (invalid) => {
    expect(() => normalizeProject({ ...project, routes: [invalid] })).toThrow('Ungültiges Projekt')
  })

  it.each([
    null, 'point', 1, [], {},
    { ...point, id: '' },
    { ...point, name: 1 },
    { ...point, description: undefined },
    { ...point, source: 'route' },
    { ...point, editable: 'false' },
    { ...point, icon: 'unknown' },
    { ...point, icon: null },
  ])('rejects invalid points: %#', (invalid) => {
    expect(() => normalizeProject({ ...project, points: [invalid] })).toThrow('Ungültiges Projekt')
  })

  it.each([
    null, '13,52', [], [13], [13, 52, 10], ['13', 52],
    [NaN, 52], [Infinity, 52], [-181, 0], [181, 0], [0, -91], [0, 91],
  ])('rejects invalid node, geometry and point coordinates: %#', (coordinate) => {
    expect(() => normalizeProject({
      ...project,
      routes: [{ ...route, nodes: [{ id: 'node', coordinate }] }],
    })).toThrow('Ungültiges Projekt')
    expect(() => normalizeProject({
      ...project,
      routes: [{ ...route, geometry: [coordinate] }],
    })).toThrow('Ungültiges Projekt')
    expect(() => normalizeProject({
      ...project,
      points: [{ ...point, coordinate }],
    })).toThrow('Ungültiges Projekt')
  })

  it('rejects sparse arrays rather than skipping entries', () => {
    expect(() => normalizeProject({ ...project, routes: Array(1) })).toThrow('Ungültiges Projekt')
    expect(() => normalizeProject({ ...project, points: Array(1) })).toThrow('Ungültiges Projekt')
  })

  it('accepts heights and timestamps matching the generated geometry without stored geometry', () => {
    const saved = {
      ...project,
      routes: [{ ...route, geometry: undefined, elevations: Array(13).fill(10), timestamps: Array(13).fill(null) }],
    }
    expect(normalizeProject(saved).routes[0].elevations).toHaveLength(13)
    expect(() => normalizeProject({
      ...saved,
      routes: [{ ...saved.routes[0], elevations: [10, 20] }],
    })).toThrow('Ungültiges Projekt')
  })
})
