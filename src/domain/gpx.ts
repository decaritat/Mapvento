import {
  defaultElevationProvider,
  getDisplayedRouteElevations,
  type ElevationProvider,
} from './elevation'
import {
  DEFAULT_ROUTE_COLOR,
  getDisplayedRouteCoordinates,
  type Coordinate,
  type MapPoint,
  type Route,
  type RouteNode,
} from './routeModel'
import { defaultPoiIcon } from './poiIconIds'
import { escapeXml } from './xml'

export type ParsedGpx = {
  routes: Route[]
  waypoints: MapPoint[]
  skippedWaypoints: number
}

function uid(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
}

export function toGpx(
  route: Route,
  points: MapPoint[],
  fallback: ElevationProvider = defaultElevationProvider,
) {
  if (!route.editable) {
    throw new Error('Schreibgeschützte GPX-Routen können nicht exportiert werden.')
  }
  const routeCoordinates = getDisplayedRouteCoordinates(route)
  const elevations = getDisplayedRouteElevations(route, fallback)
  const timestamps =
    route.timestamps?.length === routeCoordinates.length ? route.timestamps : []
  const track = routeCoordinates
    .map(([lon, lat], index) => {
      const timestamp = timestamps[index]
      const time =
        timestamp && Number.isFinite(Date.parse(timestamp))
          ? `<time>${escapeXml(timestamp)}</time>`
          : ''
      return `      <trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"><ele>${elevations[index]}</ele>${time}</trkpt>`
    })
    .join('\n')
  const waypoints = points
    .map(
      (point) =>
        `  <wpt lat="${point.coordinate[1].toFixed(7)}" lon="${point.coordinate[0].toFixed(7)}"><name>${escapeXml(
          point.name,
        )}</name><desc>${escapeXml(point.description)}</desc></wpt>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Mapvento" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${escapeXml(route.name)}</name><desc>${escapeXml(route.description)}</desc></metadata>
${waypoints}
  <trk><name>${escapeXml(route.name)}</name><type>${route.type}</type><trkseg>
${track}
    </trkseg></trk>
</gpx>`
}

function completeElevations(elevations: number[]) {
  const completed = [...elevations]
  let previousKnownIndex = -1

  elevations.forEach((elevation, index) => {
    if (!Number.isFinite(elevation)) return
    if (previousKnownIndex < 0) {
      for (let missingIndex = 0; missingIndex < index; missingIndex += 1) {
        completed[missingIndex] = elevation
      }
    } else {
      const previousElevation = elevations[previousKnownIndex]
      const gap = index - previousKnownIndex
      for (let missingIndex = previousKnownIndex + 1; missingIndex < index; missingIndex += 1) {
        const fraction = (missingIndex - previousKnownIndex) / gap
        completed[missingIndex] = previousElevation + (elevation - previousElevation) * fraction
      }
    }
    previousKnownIndex = index
  })

  if (previousKnownIndex >= 0) {
    for (let index = previousKnownIndex + 1; index < completed.length; index += 1) {
      completed[index] = elevations[previousKnownIndex]
    }
  }
  return completed
}

function parseCoordinate(element: Element): Coordinate | null {
  const longitudeText = element.getAttribute('lon')
  const latitudeText = element.getAttribute('lat')
  if (!longitudeText?.trim() || !latitudeText?.trim()) return null

  const longitude = Number(longitudeText)
  const latitude = Number(latitudeText)
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    return null
  }
  return [longitude, latitude]
}

const gpxNamespaces = [null, 'http://www.topografix.com/GPX/1/0', 'http://www.topografix.com/GPX/1/1']
const xmlnsNamespace = 'http://www.w3.org/2000/xmlns/'

function parseXmlRoot(xml: string, name: string): Element | null {
  const document = new DOMParser().parseFromString(xml, 'application/xml')
  const root = document.documentElement
  return !document.doctype && root?.localName === name && gpxNamespaces.includes(root.namespaceURI)
    ? root
    : null
}

function children(element: Element, name: string) {
  return Array.from(element.children).filter((child) =>
    child.localName === name && child.namespaceURI === element.namespaceURI,
  )
}

function text(element: Element, name: string) {
  return children(element, name)[0]?.textContent?.trim()
}

function readTrack(track: Element) {
  const points = children(track, 'trkseg').flatMap((segment) => children(segment, 'trkpt'))
  if (!points.length) return null
  const coordinates = points.map(parseCoordinate)
  if (!coordinates.every((coordinate): coordinate is Coordinate => coordinate !== null)) return null
  return { points, coordinates }
}

export function matchesOriginalGpxTrack(xml: string, geometry: Coordinate[]) {
  const root = parseXmlRoot(xml, 'trk')
  const coordinates = root && readTrack(root)?.coordinates
  return coordinates?.length === geometry.length &&
    coordinates.every(([lon, lat], index) => lon === geometry[index][0] && lat === geometry[index][1])
}

function serializeTrack(root: Element, track: Element) {
  const standaloneTrack = track.ownerDocument.importNode(track, true)
  for (const attribute of root.attributes) {
    if (attribute.namespaceURI === xmlnsNamespace &&
        !standaloneTrack.hasAttributeNS(xmlnsNamespace, attribute.localName)) {
      standaloneTrack.setAttributeNS(xmlnsNamespace, attribute.name, attribute.value)
    }
  }
  return new XMLSerializer().serializeToString(standaloneTrack)
}

export function parseGpx(xml: string): ParsedGpx | null {
  const root = parseXmlRoot(xml, 'gpx')
  if (!root) return null
  const tracks = children(root, 'trk')
  if (!tracks.length) return null
  const metadata = children(root, 'metadata')[0] ?? root
  const routes: Route[] = []
  for (const track of tracks) {
    const data = readTrack(track)
    if (!data) return null
    const { points, coordinates } = data
    const nodes: RouteNode[] = coordinates.map((coordinate) => ({ id: uid('node'), coordinate }))
    const elevations = points.map((point) => {
      const value = text(point, 'ele')
      return value ? Number(value) : Number.NaN
    })
    const timestamps = points.map((point) => {
      const value = text(point, 'time')
      return value && Number.isFinite(Date.parse(value)) ? value : null
    })
    const name = text(track, 'name') || (tracks.length === 1
      ? text(metadata, 'name') || 'Importierte GPX-Route'
      : `Importierte GPX-Route ${routes.length + 1}`)
    const description = text(track, 'desc') || text(metadata, 'desc') || 'Aus einer GPX-Datei importiert.'
    const gpxType = text(track, 'type')
    routes.push({
      id: uid('route'),
      name,
      description: description.slice(0, 180),
      type: /cycl|bik|bicycl/i.test(gpxType ?? '') ? 'cycling' : 'hiking',
      ...(gpxType ? { gpxType } : {}),
      color: DEFAULT_ROUTE_COLOR,
      editable: false,
      nodes,
      geometry: coordinates,
      ...(elevations.some(Number.isFinite)
        ? { elevations: completeElevations(elevations) }
        : {}),
      ...(timestamps.some(Boolean) ? { timestamps } : {}),
      originalGpxTrack: serializeTrack(root, track),
      routingState: 'ready',
    })
  }

  const routeIds = routes.map((route) => route.id)
  const waypointElements = children(root, 'wpt')
  const parsedWaypoints = waypointElements.map((waypoint, index) => {
    const coordinate = parseCoordinate(waypoint)
    if (!coordinate) return null
    return {
      id: uid('point'),
      name: text(waypoint, 'name') || `GPX-Wegpunkt ${index + 1}`,
      description: (text(waypoint, 'desc') || '').slice(0, 180),
      coordinate,
      source: 'poi' as const,
      routeIds: [...routeIds],
      editable: false,
      icon: defaultPoiIcon,
    }
  })
  const waypoints = parsedWaypoints.filter((waypoint) => waypoint !== null)
  return {
    routes,
    waypoints,
    skippedWaypoints: waypointElements.length - waypoints.length,
  }
}
