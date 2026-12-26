import { describe, expect, it } from 'vitest'
import {
  getCumulativeDistances,
  getDisplayedRouteCoordinates,
  getRouteInsertionIndex,
  getRoutePositionKm,
  type Route,
} from '../src/domain/routeModel'
import {
  getAutomaticDistanceMarkerStepKm,
  formatDuration,
  formatDistanceAxis,
  formatRouteMetrics,
  getDistanceMarkers,
  getDistanceScale,
  getElevationScale,
  isValidDistanceMarkerStepKm,
  profileDetailsAtFraction,
  profileDetailsAtIndex,
  routeMetrics,
  selectedRoutePointDetails,
} from '../src/domain/routeMetrics'
import { DEFAULT_SETTINGS } from '../src/domain/settings'
import { analyzeSection } from '../src/domain/routeSection'

function createRoute(type: Route['type'] = 'hiking'): Route {
  return {
    id: 'route-1',
    name: 'Teststrecke',
    description: '',
    type,
    color: '#000000',
    editable: true,
    nodes: [
      { id: 'node-1', coordinate: [0, 0] },
      { id: 'node-2', coordinate: [0.02, 0] },
    ],
    geometry: [[0, 0], [0.01, 0], [0.02, 0]],
    elevations: [100, 150, 120],
  }
}

describe('route section analysis', () => {
  it('clips the displayed path and interpolates heights, elapsed time and both endpoints', () => {
    const route = createRoute()
    route.timestamps = ['2026-01-01T10:00Z', null, '2026-01-01T11:00Z']
    const full = routeMetrics(route)
    const section = analyzeSection(route, full, { start: full.length / 4, end: full.length * 0.75 })
    expect(section.coordinates).toHaveLength(3)
    expect(section.coordinates[0][0]).toBeCloseTo(0.005)
    expect(section.coordinates[2][0]).toBeCloseTo(0.015)
    expect(section.metrics.length).toBeCloseTo(full.length / 2)
    expect(section.metrics).toMatchObject({
      high: 150, low: 125, ascent: 25, descent: 15, durationMinutes: 30, durationSource: 'timestamps',
    })
    expect(section.pointAt(0)).toMatchObject({ distance: 0, elapsedMinutes: 0, elevation: 125 })
    expect(section.pointAt(1)).toMatchObject({ elapsedMinutes: 15, profileFraction: 0.5 })
    expect(section.pointAt(2)).toMatchObject({ elapsedMinutes: 30, elevation: 135 })
    expect(route.elevations).toEqual([100, 150, 120])
  })

  it('uses one estimate for unbracketed or reversed times, even between two geometry points', () => {
    const route = createRoute('cycling')
    const full = routeMetrics(route)
    const start = full.length / 8
    const end = full.length / 4
    for (const first of [null, '2026-01-01T11:00Z']) {
      route.timestamps = [first, '2026-01-01T10:00Z', '2026-01-01T12:00Z']
      const section = analyzeSection(route, full, { start, end })
      expect(section.metrics).toMatchObject({
        durationSource: 'estimated', durationMinutes: 2, elevations: [112.5, 125], ascent: 12.5, descent: 0,
      })
      expect(section.coordinates).toHaveLength(2)
    }
  })

  it('excludes boundary pauses, includes interior pauses and preserves the complete route', () => {
    const route = createRoute()
    route.geometry = [[0, 0], [0.01, 0], [0.01, 0], [0.02, 0]]
    route.elevations = [100, 150, 150, 120]
    route.timestamps = ['10:00', '10:10', '10:25', '10:35'].map((time) => `2026-01-01T${time}Z`)
    const full = routeMetrics(route)
    const stop = full.distances[1]
    const section = (start: number, end: number) => analyzeSection(route, full, { start, end }).metrics
    expect(section(0, stop).durationMinutes).toBe(10)
    expect(section(stop, full.length).durationMinutes).toBe(10)
    expect(section(stop * 0.5, stop * 1.5).durationMinutes).toBe(25)
    expect(section(0, full.length)).toEqual(full)
  })
})

describe('route geometry and metrics', () => {
  it('finds the route segment nearest to a new point', () => {
    const route = createRoute()
    const nodes: Route['nodes'] = [
      ...route.nodes,
      { id: 'node-3', coordinate: [0.04, 0] },
    ]

    expect(getRouteInsertionIndex(nodes, [0.005, 0.001])).toBe(1)
    expect(getRouteInsertionIndex(nodes, [0.038, 0.001])).toBe(2)
    expect(getRouteInsertionIndex([route.nodes[0]], [0.005, 0])).toBeNull()
  })

  it('identifies the waypoint segment from the displayed routed geometry', () => {
    const nodes: Route['nodes'] = [
      { id: 'one', coordinate: [0, 0] },
      { id: 'two', coordinate: [1, 0] },
      { id: 'three', coordinate: [2, 0] },
      { id: 'four', coordinate: [3, 0] },
    ]
    const geometry: Route['geometry'] = [[0, 0], [2.5, 2], [1, 0], [2, 0], [3, 0]]

    expect(getRouteInsertionIndex(nodes, [1.25, 1], geometry)).toBe(1)
    expect(getRouteInsertionIndex(nodes, [1.5, 0], geometry)).toBe(2)
    expect(getRouteInsertionIndex(nodes, [2.5, 0], geometry)).toBe(3)
  })

  it('matches snapped waypoints in route order when the geometry revisits a waypoint', () => {
    const nodes: Route['nodes'] = [
      { id: 'one', coordinate: [0, 0] },
      { id: 'two', coordinate: [1, 1.01] },
      { id: 'three', coordinate: [2, 0.01] },
      { id: 'four', coordinate: [3, 0] },
    ]
    const geometry: Route['geometry'] = [[0, 0], [2, 0], [1, 0.2], [1, 1], [2, 0], [3, 0]]

    expect(getRouteInsertionIndex(nodes, [1.5, 0.5], geometry)).toBe(2)
    expect(getRouteInsertionIndex(nodes, [2.5, 0], geometry)).toBe(3)
  })

  it('locates POIs on the displayed route and chooses the first equally near position', () => {
    const route = createRoute()
    route.geometry = [[0, 0], [0, 1], [2, 1], [2, 0]]
    const position = getRoutePositionKm(route, [1, 1.01])
    expect(position).not.toBeNull()
    expect(position!).toBeGreaterThan(getCumulativeDistances(route.geometry)[1])

    route.geometry = [[0, 0], [1, 0], [0, 0], [1, 0]]
    const repeatedPathPosition = getRoutePositionKm(route, [0.5, 0.1])
    expect(repeatedPathPosition).toBeCloseTo(getCumulativeDistances([[0, 0], [1, 0]])[1] / 2)
  })

  it('returns no route position when the displayed path has no segment', () => {
    const route = createRoute()
    route.nodes = []
    delete route.geometry
    expect(getRoutePositionKm(route, [0, 0])).toBeNull()
    route.nodes = [{ id: 'only', coordinate: [0, 0] }]
    expect(getRoutePositionKm(route, [0, 0])).toBeNull()
  })

  it('handles multiple and coincident waypoints on a single geometry segment', () => {
    const nodes: Route['nodes'] = [
      { id: 'one', coordinate: [0, 0] },
      { id: 'two', coordinate: [0.8, 0] },
      { id: 'three', coordinate: [0.2, 0] },
      { id: 'four', coordinate: [1, 0] },
    ]

    expect(getRouteInsertionIndex(nodes, [0.9, 0], [[0, 0], [1, 0]])).toBe(3)
    expect(getRouteInsertionIndex(nodes, [0, 0], [[0, 0], [0, 0]])).toBe(3)
  })

  it('uses the routed geometry and accumulates segment distances', () => {
    const route = createRoute()
    const coordinates = getDisplayedRouteCoordinates(route)
    const distances = getCumulativeDistances(coordinates)

    expect(coordinates).toEqual(route.geometry)
    expect(distances).toHaveLength(3)
    expect(distances[0]).toBe(0)
    expect(distances[1]).toBeCloseTo(1.1119, 3)
    expect(distances[2]).toBeCloseTo(distances[1] * 2, 3)
  })

  it('calculates ascent, descent, extrema, and hiking duration from route elevations', () => {
    const metrics = routeMetrics(createRoute())

    expect(metrics.ascent).toBe(50)
    expect(metrics.descent).toBe(30)
    expect(metrics.high).toBe(150)
    expect(metrics.low).toBe(100)
    expect(metrics.length).toBeCloseTo(2.2239, 3)
    expect(metrics.durationMinutes).toBe(35)
  })

  it('uses the cycling speed when estimating duration', () => {
    expect(routeMetrics(createRoute('cycling')).durationMinutes).toBe(14)
  })

  it('uses imported GPX timestamps for duration when available', () => {
    const route = createRoute()
    route.timestamps = [
      '2025-05-01T10:00:00Z',
      '2025-05-01T10:30:00Z',
      '2025-05-01T11:30:00Z',
    ]

    expect(routeMetrics(route).durationMinutes).toBe(90)
    expect(formatRouteMetrics(routeMetrics(route), DEFAULT_SETTINGS.units).duration).toBe('1 h 30 min')
    expect(profileDetailsAtFraction(route, 0.5)?.elapsedMinutes).toBe(30)
  })

  it('formats unavailable, estimated and timestamped metrics without changing their calculations', () => {
    const route = createRoute()
    const empty = { ...route, nodes: [], geometry: undefined, elevations: undefined }
    const single = { ...empty, nodes: [route.nodes[0]], elevations: [100] }
    const coincident = { ...route, geometry: [[0, 0], [0, 0]] as Route['geometry'], elevations: [100, 100] }
    const unavailable = { distance: '–', duration: '–', ascent: '–', descent: '–', high: '–', low: '–' }
    for (const candidate of [empty, single, coincident]) {
      expect(formatRouteMetrics(routeMetrics(candidate), DEFAULT_SETTINGS.units)).toEqual(unavailable)
    }
    const units = { distance: 'mi', elevation: 'ft', duration: 'minutes' } as const
    expect(formatRouteMetrics(routeMetrics(route), units)).toMatchObject({
      distance: '1,4', duration: 'ca. 35 min', high: '492', low: '328',
    })
    const fallback = { ...route, elevations: undefined }
    expect(formatRouteMetrics(routeMetrics(fallback), DEFAULT_SETTINGS.units)).toMatchObject({
      distance: '2,2', high: '600', low: '588',
    })
    expect(formatRouteMetrics({ ...routeMetrics(route), length: 1234.56, high: 1234.6 }, DEFAULT_SETTINGS.units))
      .toMatchObject({ distance: '1.234,6', high: '1.235' })
    expect(formatDistanceAxis(0.5)).toBe('0,5')
    expect(formatDistanceAxis(1)).toBe('1')
    expect(formatDistanceAxis(1234)).toBe('1.234')
  })

  it('falls back to generated geometry and elevations when routed data is unavailable', () => {
    const route = createRoute()
    delete route.geometry
    delete route.elevations

    expect(getDisplayedRouteCoordinates(route)).toHaveLength(13)
    expect(routeMetrics(route).elevations).toHaveLength(13)
  })

  it('keeps synthetic metrics and profile values for geometry without stored elevations', () => {
    const route = createRoute()
    delete route.elevations

    const metrics = routeMetrics(route)
    expect(metrics.elevations).toEqual([588, 594, 600])
    expect(metrics.ascent).toBe(12)
    expect(metrics.descent).toBe(0)
    expect(metrics.high).toBe(600)
    expect(metrics.low).toBe(588)
    expect(profileDetailsAtFraction(route, 0.5)?.elevation).toBe(594)
  })

  it('uses a replacement fallback consistently in metrics and profile details', () => {
    const route = createRoute()
    delete route.elevations
    const fallback = { elevationAt: ([lon]: [number, number]) => 100 + lon * 1000 }

    expect(routeMetrics(route, fallback).elevations).toEqual([100, 110, 120])
    expect(profileDetailsAtFraction(route, 0.5, fallback)?.elevation).toBe(110)
    expect(selectedRoutePointDetails(route, 'node-2', fallback)?.elevation).toBe(120)
    expect(
      profileDetailsAtIndex({ ...route, nodes: [], geometry: undefined }, 0, undefined, fallback)
        .elevation,
    ).toBe(100)
  })

  it('resolves profile fractions to the nearest sampled point and clamps the ends', () => {
    const route = createRoute()
    const midpoint = profileDetailsAtFraction(route, 0.5)

    expect(midpoint).toMatchObject({
      coordinate: [0.01, 0],
      elevation: 150,
      profileFraction: 0.5,
      elapsedMinutes: 20,
    })
    expect(profileDetailsAtFraction(route, -1)?.coordinate).toEqual([0, 0])
    expect(profileDetailsAtFraction(route, 2)?.coordinate).toEqual([0.02, 0])
    expect(profileDetailsAtFraction(route, Number.NaN)).toBeNull()
  })

  it('finds the profile location for a selected route waypoint', () => {
    const details = selectedRoutePointDetails(createRoute(), 'node-2')

    expect(details?.nodeIndex).toBe(1)
    expect(details?.coordinate).toEqual([0.02, 0])
    expect(selectedRoutePointDetails(createRoute(), 'missing')).toBeNull()
  })

  it('creates usable distance and elevation scales for zero and varied values', () => {
    expect(getDistanceScale(0)).toEqual({ max: 1, step: 1, ticks: [0, 1] })
    expect(getDistanceScale(10).ticks.at(-1)).toBe(10)
    expect(getElevationScale([])).toEqual({ min: 0, max: 50, step: 50 })
    expect(getElevationScale([101, 249])).toEqual({ min: 100, max: 250, step: 50 })
  })

  it('creates distance markers at interpolated route positions', () => {
    const markers = getDistanceMarkers(createRoute(), 1)

    expect(markers.map((marker) => marker.distance)).toHaveLength(3)
    expect(markers.map((marker) => marker.distance).slice(0, 2)).toEqual([1, 2])
    expect(markers.at(-1)?.distance).toBeCloseTo(2.2239, 3)
    expect(markers[0].coordinate[0]).toBeCloseTo(0.00899, 3)
    expect(getDistanceMarkers(createRoute(), 0)).toEqual([])
    expect(isValidDistanceMarkerStepKm(-1)).toBe(false)
    expect(isValidDistanceMarkerStepKm(0.1)).toBe(true)
  })

  it('chooses a rounded automatic marker step from the map scale', () => {
    expect(getAutomaticDistanceMarkerStepKm(7, 51)).toBe(100)
    expect(getAutomaticDistanceMarkerStepKm(14, 51)).toBe(1)
  })

  it('formats route durations in minutes or hours', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(125)).toBe('2 h 5 min')
  })
})
