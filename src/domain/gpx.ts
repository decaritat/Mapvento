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
  type ProjectFile,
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
  return serializeGpx(route, [route], points, fallback)
}

export function lacksOriginalGpxTrack(route: Route) {
  return !route.editable && !route.originalGpxTrack
}

function serializeRouteTrack(route: Route, fallback: ElevationProvider) {
  if (!route.editable && route.originalGpxTrack) return exportOriginalTrack(route.originalGpxTrack)

  const routeCoordinates = getDisplayedRouteCoordinates(route)
  const elevations = route.editable ? getDisplayedRouteElevations(route, fallback) : route.elevations
  const timestamps =
    route.timestamps?.length === routeCoordinates.length ? route.timestamps : []
  const trackType = route.editable ? route.type : route.gpxType
  const type = trackType ? `<type>${escapeXml(trackType)}</type>` : ''
  const coordinate = (value: number) => route.editable ? value.toFixed(7)
    : value.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 21 })
  const track = routeCoordinates
    .map(([lon, lat], index) => {
      const timestamp = timestamps[index]
      const time =
        timestamp && Number.isFinite(Date.parse(timestamp))
          ? `<time>${escapeXml(timestamp)}</time>`
          : ''
      const height = elevations?.[index]
      const ele = height !== undefined && Number.isFinite(height) ? `<ele>${height}</ele>` : ''
      return `      <trkpt lat="${coordinate(lat)}" lon="${coordinate(lon)}">${ele}${time}</trkpt>`
    })
    .join('\n')
  return `  <trk><name>${escapeXml(route.name)}</name><desc>${escapeXml(route.description)}</desc>${type}<trkseg>
${track}
    </trkseg></trk>`
}

function serializeGpx(
  metadata: { name: string; description: string },
  routes: Route[],
  points: MapPoint[],
  fallback = defaultElevationProvider,
) {
  const waypoints = [...new Map(points.map((point) => [point.id, point])).values()]
    .map(
      (point) =>
        `  <wpt lat="${point.coordinate[1].toFixed(7)}" lon="${point.coordinate[0].toFixed(7)}"><name>${escapeXml(
          point.name,
        )}</name><desc>${escapeXml(point.description)}</desc></wpt>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Mapvento" xmlns="${gpx11Namespace}">
  <metadata><name>${escapeXml(metadata.name)}</name><desc>${escapeXml(metadata.description)}</desc></metadata>
${waypoints}
${routes.map((route) => serializeRouteTrack(route, fallback)).join('\n')}
</gpx>`
}

export type GpxExportFile = { filename: string; content: string }

function filenameStem(name: string) {
  const stem = name.toLowerCase().normalize('NFKD').replaceAll(/\p{Mark}/gu, '')
    .replaceAll(/[^a-z0-9]+/g, '-').slice(0, 200).replace(/^-|-$/g, '') || 'tour'
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(stem) ? `tour-${stem}` : stem
}

export function createGpxExport(
  project: Pick<ProjectFile, 'name' | 'description' | 'routes' | 'points'>,
  selectedIds: ReadonlySet<string>,
  mode: 'combined' | 'separate',
  includeUnassigned: boolean,
): GpxExportFile[] {
  const routes = project.routes.filter((route) => selectedIds.has(route.id))
  if (!routes.length) throw new Error('Keine Tour für den GPX-Export ausgewählt.')
  const unassigned = includeUnassigned ? project.points.filter((point) => !point.routeIds.length) : []
  if (mode === 'combined') {
    const metadata = routes.length === 1 ? routes[0] : project
    const routeIds = new Set(routes.map(({ id }) => id))
    const points = project.points.filter((point) => point.routeIds.length
      ? point.routeIds.some((id) => routeIds.has(id))
      : includeUnassigned)
    return [{ filename: `${filenameStem(metadata.name)}.gpx`, content: serializeGpx(metadata, routes, points) }]
  }

  const used = new Set<string>()
  const files = routes.map((route) => {
    const stem = filenameStem(route.name)
    let filename = `${stem}.gpx`
    for (let index = 2; used.has(filename); index += 1) filename = `${stem}-${index}.gpx`
    used.add(filename)
    const points = project.points.filter((point) => point.routeIds.includes(route.id))
    return { filename, content: toGpx(route, points) }
  })
  if (unassigned.length) {
    files.push({
      filename: '_unassigned-poi.gpx',
      content: serializeGpx({ name: 'Unzugeordnete POIs', description: '' }, [], unassigned),
    })
  }
  return files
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

const gpx10Namespace = 'http://www.topografix.com/GPX/1/0'
const gpx11Namespace = 'http://www.topografix.com/GPX/1/1'
const gpxNamespaces = [null, gpx10Namespace, gpx11Namespace]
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

function exportOriginalTrack(xml: string) {
  const track = parseXmlRoot(xml, 'trk')
  if (!track) throw new Error('Gespeicherter GPX-Originaltrack ist ungültig.')
  if (track.namespaceURI === gpx11Namespace) {
    if (track.prefix && !track.hasAttributeNS(xmlnsNamespace, 'xmlns')) {
      track.setAttributeNS(xmlnsNamespace, 'xmlns', '')
    }
    return new XMLSerializer().serializeToString(track)
  }

  // Older GPX uses the same geometry but needs the 1.1 namespace and field layout.
  const document = track.ownerDocument
  function convert(element: Element): Element {
    const target = document.createElementNS(gpx11Namespace, element.localName)
    for (const attribute of element.attributes) {
      if (attribute.namespaceURI !== xmlnsNamespace || attribute.name !== 'xmlns') {
        target.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value)
      }
    }
    const extensions = document.createElementNS(gpx11Namespace, 'extensions')
    for (const child of element.childNodes) {
      if (!(child instanceof Element)) {
        target.append(child.cloneNode(true))
      } else if (child.namespaceURI !== element.namespaceURI || ['course', 'speed'].includes(child.localName)) {
        const preserved = child.namespaceURI ? child.cloneNode(true) : document.createElementNS(gpx10Namespace, child.localName)
        if (!child.namespaceURI) preserved.textContent = child.textContent
        extensions.append(preserved)
      } else if (child.localName === 'extensions') {
        for (const extension of child.childNodes) extensions.append(extension.cloneNode(true))
      } else if (child.localName === 'url') {
        const link = document.createElementNS(gpx11Namespace, 'link')
        link.setAttribute('href', child.textContent ?? '')
        const label = children(element, 'urlname')[0]
        if (label) {
          const linkText = document.createElementNS(gpx11Namespace, 'text')
          linkText.textContent = label.textContent
          link.append(linkText)
        }
        target.append(link)
      } else if (child.localName === 'urlname') {
        if (!children(element, 'url').length) {
          const label = document.createElementNS(gpx10Namespace, 'urlname')
          label.textContent = child.textContent
          extensions.append(label)
        }
      } else {
        target.append(convert(child))
      }
    }
    if (extensions.hasChildNodes()) {
      target.insertBefore(extensions, element.localName === 'trk' ? children(target, 'trkseg')[0] ?? null : null)
    }
    return target
  }
  return new XMLSerializer().serializeToString(convert(track))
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
