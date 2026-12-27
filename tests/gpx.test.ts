import { describe, expect, it } from 'vitest'
import { parseGpx, toGpx } from '../src/domain/gpx'
import { routeMetrics } from '../src/domain/routeMetrics'
import type { MapPoint, Route } from '../src/domain/routeModel'

const route: Route = {
  id: 'route-1',
  name: 'Wald & Fluss',
  description: 'Eine <schöne> "Tour" & mehr',
  type: 'cycling',
  color: '#123456',
  editable: true,
  nodes: [
    { id: 'node-1', coordinate: [13.4, 52.5] },
    { id: 'node-2', coordinate: [13.41, 52.51] },
  ],
  geometry: [[13.4, 52.5], [13.41, 52.51]],
  elevations: [34, 41],
}

const points: MapPoint[] = [
  {
    id: 'point-1',
    name: 'Quelle & Rastplatz',
    description: 'Wasser <hier>',
    coordinate: [13.405, 52.505],
    source: 'manual',
    routeIds: [],
  },
]

describe('GPX import and export', () => {
  it('exports route metadata, coordinates, elevations, and escaped waypoints', () => {
    const document = new DOMParser().parseFromString(toGpx(route, points), 'application/xml')

    expect(document.querySelector('parsererror')).toBeNull()
    expect(document.querySelector('metadata name')?.textContent).toBe(route.name)
    expect(document.querySelector('metadata desc')?.textContent).toBe(route.description)
    expect(document.querySelector('trk type')?.textContent).toBe('cycling')
    expect(document.querySelectorAll('trkpt')).toHaveLength(2)
    expect(document.querySelector('trkpt ele')?.textContent).toBe('34')
    expect(document.querySelector('wpt name')?.textContent).toBe(points[0].name)
    expect(document.querySelector('wpt desc')?.textContent).toBe(points[0].description)
  })

  it('does not change the GPX track or waypoints when their map visibility changes', () => {
    const assigned = { ...points[0], routeIds: [route.id] }
    expect(toGpx({ ...route, visibility: 'hidden' }, [{ ...assigned, visibility: 'hidden' }]))
      .toBe(toGpx(route, [assigned]))
  })

  it('imports route metadata, coordinates, and elevations as read-only', () => {
    const imported = parseGpx(toGpx(route, []))

    expect(imported).not.toBeNull()
    expect(imported?.routes).toMatchObject([{
      name: route.name,
      description: route.description,
      type: 'cycling',
      gpxType: 'cycling',
      editable: false,
      geometry: route.geometry,
      elevations: route.elevations,
      routingState: 'ready',
    }])
  })

  it('imports GPX waypoints as POIs with their names, descriptions, and coordinates', () => {
    const imported = parseGpx(toGpx(route, points))

    expect(imported?.waypoints).toMatchObject([
      {
        name: points[0].name,
        description: points[0].description,
        coordinate: points[0].coordinate,
        source: 'poi',
        editable: false,
        routeIds: [imported?.routes[0].id],
      },
    ])
    expect(imported?.waypoints[0].icon).toBeDefined()
  })

  it('imports tracks in file order with shared waypoints and retains original segment and point data', () => {
    const imported = parseGpx(`<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1" xmlns:x="urn:example">
      <g:metadata><g:name>Dateiname</g:name><g:desc>Dateibeschreibung</g:desc></g:metadata>
      <g:wpt lat="52.5" lon="13.4"><g:name>Quelle</g:name><g:desc>Wasser</g:desc></g:wpt>
      <g:wpt lat="91" lon="13.4"/>
      <g:trk><g:name>Etappe A</g:name><g:desc>Beschreibung A</g:desc><g:type>bike</g:type>
        <g:trkseg><g:trkpt lat="52.500000001" lon="13.4"><g:ele>100</g:ele><g:time>2025-05-01T10:00:00Z</g:time>
          <g:extensions><x:cadence>81</x:cadence></g:extensions></g:trkpt></g:trkseg>
        <g:trkseg><g:trkpt lat="52.6" lon="13.5"/></g:trkseg>
      </g:trk>
      <g:trk><g:trkseg><g:trkpt lat="49" lon="8"/></g:trkseg></g:trk>
    </g:gpx>`)!

    expect(imported.routes).toMatchObject([
      { name: 'Etappe A', description: 'Beschreibung A', type: 'cycling', gpxType: 'bike',
        geometry: [[13.4, 52.500000001], [13.5, 52.6]], elevations: [100, 100],
        timestamps: ['2025-05-01T10:00:00Z', null], editable: false },
      { name: 'Importierte GPX-Route 2', description: 'Dateibeschreibung', type: 'hiking',
        geometry: [[8, 49]], editable: false },
    ])
    expect(imported.waypoints).toMatchObject([
      { name: 'Quelle', description: 'Wasser', routeIds: imported.routes.map(({ id }) => id), editable: false },
    ])
    expect(imported.skippedWaypoints).toBe(1)

    const original = new DOMParser().parseFromString(imported.routes[0].originalGpxTrack!, 'application/xml')
    const namespace = 'http://www.topografix.com/GPX/1/1'
    const segments = Array.from(original.getElementsByTagNameNS(namespace, 'trkseg'))
    expect(segments.map((segment) => segment.getElementsByTagNameNS(namespace, 'trkpt').length)).toEqual([1, 1])
    expect(segments[0].firstElementChild?.getAttribute('lat')).toBe('52.500000001')
    expect(segments[1].getElementsByTagNameNS(namespace, 'ele')).toHaveLength(0)
    expect(original.getElementsByTagNameNS('urn:example', 'cadence')[0].textContent).toBe('81')
  })

  it('uses metadata defaults and available elevation data while remaining read-only', () => {
    const imported = parseGpx(
      '<gpx><trk><trkseg><trkpt lat="52.5" lon="13.4"><ele>10</ele></trkpt><trkpt lat="52.6" lon="13.5"/></trkseg></trk></gpx>',
    )

    expect(imported?.routes[0]).toMatchObject({
      name: 'Importierte GPX-Route',
      description: 'Aus einer GPX-Datei importiert.',
      editable: false,
    })
    expect(imported?.routes[0].gpxType).toBeUndefined()
    expect(imported?.routes[0].elevations).toEqual([10, 10])
    expect(imported?.routes[0].nodes[0].coordinate).toEqual([13.4, 52.5])
  })

  it('imports timestamps for duration metrics and preserves them in GPX data', () => {
    const routeWithTimes: Route = {
      ...route,
      timestamps: ['2025-05-01T10:00:00Z', '2025-05-01T11:30:00Z'],
    }

    const imported = parseGpx(toGpx(routeWithTimes, []))

    expect(imported?.routes[0].timestamps).toEqual(routeWithTimes.timestamps)
    expect(imported?.routes[0].editable).toBe(false)
  })

  it('prevents GPX export of read-only routes', () => {
    expect(() => toGpx({ ...route, editable: false }, [])).toThrow(
      'Schreibgeschützte GPX-Routen können nicht exportiert werden.',
    )
  })

  it('uses imported timestamps and elevations in route statistics', () => {
    const imported = parseGpx(
      '<gpx><trk><trkseg><trkpt lat="52.5" lon="13.4"><ele>100</ele><time>2025-05-01T10:00:00Z</time></trkpt><trkpt lat="52.51" lon="13.41"><ele>140</ele><time>2025-05-01T11:00:00Z</time></trkpt></trkseg></trk></gpx>',
    )

    expect(imported).not.toBeNull()
    expect(routeMetrics(imported!.routes[0]).durationMinutes).toBe(60)
    expect(routeMetrics(imported!.routes[0]).high).toBe(140)
    expect(routeMetrics(imported!.routes[0]).ascent).toBe(40)
  })

  it('prefers imported and interpolated GPX heights over a replacement fallback', () => {
    const imported = parseGpx(
      '<gpx><trk><trkseg><trkpt lat="52.5" lon="13.4"><ele>100</ele></trkpt><trkpt lat="52.51" lon="13.41"/><trkpt lat="52.52" lon="13.42"><ele>140</ele></trkpt></trkseg></trk></gpx>',
    )
    expect(imported).not.toBeNull()
    const fallback = { elevationAt: () => 999 }

    expect(imported!.routes[0].elevations).toEqual([100, 120, 140])
    expect(routeMetrics(imported!.routes[0], fallback).elevations).toEqual([100, 120, 140])
    expect(routeMetrics(imported!.routes[0], fallback).ascent).toBe(40)
  })

  it('uses the same replacement fallback for GPX exports', () => {
    const document = new DOMParser().parseFromString(
      toGpx({ ...route, elevations: undefined }, [], { elevationAt: () => 123 }),
      'application/xml',
    )

    expect(Array.from(document.querySelectorAll('trkpt ele'), (ele) => ele.textContent))
      .toEqual(['123', '123'])
  })

  it('exports stored elevations in preference to a replacement fallback', () => {
    const document = new DOMParser().parseFromString(
      toGpx(route, [], { elevationAt: () => 123 }),
      'application/xml',
    )

    expect(Array.from(document.querySelectorAll('trkpt ele'), (ele) => ele.textContent))
      .toEqual(['34', '41'])
  })

  it('rejects malformed GPX and documents without track points', () => {
    expect(parseGpx('<gpx><broken></gpx>')).toBeNull()
    expect(parseGpx('<gpx><metadata><name>Kein Track</name></metadata></gpx>')).toBeNull()
    expect(
      parseGpx('<gpx><trk><trkseg><trkpt lat="91" lon="13"/></trkseg></trk></gpx>'),
    ).toBeNull()
    expect(parseGpx('<gpx><trk><trkseg><trkpt lat="52.5"/></trkseg></trk></gpx>')).toBeNull()
    expect(parseGpx('<data><trk><trkseg><trkpt lat="52.5" lon="13.4"/></trkseg></trk></data>')).toBeNull()
    expect(parseGpx('<gpx><trk><trkseg><trkpt lat="52.5" lon="13.4"/></trkseg></trk><trk/></gpx>')).toBeNull()
  })
})
