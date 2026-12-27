import { getDisplayedRouteCoordinates, PROJECT_VERSION, type Coordinate, type MapPoint, type ProjectFile, type Route, type RouteNode } from './routeModel'
import { isPoiIconId } from './poiIconIds'
import { DEFAULT_LAYER_ID, isPersistableLayerId, isPersistableOverlayId } from './mapLayers'
import { VISIBILITY_STATES } from './visibility'
import { matchesOriginalGpxTrack } from './gpx'

const initialRoute: Route = {
  id: 'route-1',
  name: 'Neue 1. Route',
  description: '',
  type: 'hiking',
  editable: true,
  nodes: [],
  showDistanceMarkers: false,
  distanceMarkerMode: 'auto',
  distanceMarkerStepKm: 1,
}

export const initialProject: ProjectFile = {
  version: PROJECT_VERSION,
  name: 'Mein Outdoor-Projekt',
  description: '',
  routes: [initialRoute],
  points: [],
  activeRouteId: initialRoute.id,
  mapLayerId: DEFAULT_LAYER_ID,
}

function invalid(path: string, detail: string): never {
  throw new Error(`Ungültiges Projekt: ${path} ${detail}`)
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid(path, 'muss ein Objekt sein.')
  }
  return value as Record<string, unknown>
}

function string(value: unknown, path: string): string {
  if (typeof value !== 'string') return invalid(path, 'muss eine Zeichenfolge sein.')
  return value
}

function id(value: unknown, path: string): string {
  const result = string(value, path)
  if (!result.trim()) return invalid(path, 'darf nicht leer sein.')
  return result
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') return invalid(path, 'muss ein Wahrheitswert sein.')
  return value
}

function number(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return invalid(path, 'muss eine endliche Zahl sein.')
  }
  return value
}

function oneOf<const T extends string>(
  value: unknown,
  values: readonly T[],
  path: string,
): T {
  if (typeof value !== 'string') return invalid(path, 'enthält einen unbekannten Wert.')
  const result = values.find((item) => item === value)
  if (result === undefined) return invalid(path, 'enthält einen unbekannten Wert.')
  return result
}

function array<T>(
  value: unknown,
  path: string,
  parse: (item: unknown, path: string) => T,
): T[] {
  if (!Array.isArray(value)) return invalid(path, 'muss eine Liste sein.')
  return Array.from(value, (item: unknown, index: number) => parse(item, `${path}[${index}]`))
}

function optional<T>(
  value: unknown,
  path: string,
  parse: (item: unknown, path: string) => T,
): T | undefined {
  return value === undefined ? undefined : parse(value, path)
}

function coordinate(value: unknown, path: string): Coordinate {
  if (!Array.isArray(value) || value.length !== 2) {
    return invalid(path, 'muss aus Längen- und Breitengrad bestehen.')
  }
  const longitude = number(value[0], `${path}[0]`)
  const latitude = number(value[1], `${path}[1]`)
  if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
    return invalid(path, 'liegt außerhalb des gültigen Koordinatenbereichs.')
  }
  return [longitude, latitude]
}

function node(value: unknown, path: string, currentFormat: boolean): RouteNode {
  const data = object(value, path)
  return {
    id: id(data.id, `${path}.id`),
    coordinate: coordinate(data.coordinate, `${path}.coordinate`),
    segmentMode: currentFormat ? optional(data.segmentMode, `${path}.segmentMode`, (item, itemPath) =>
      oneOf(item, ['routed', 'straight'], itemPath),
    ) : undefined,
  }
}

function uniqueIds(items: Array<{ id: string }>, path: string) {
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    invalid(path, 'enthält mehrfach vergebene IDs.')
  }
}

function timestamp(value: unknown, path: string): string | null {
  if (value === null) return null
  const result = string(value, path)
  if (!Number.isFinite(Date.parse(result))) return invalid(path, 'ist kein gültiger Zeitstempel.')
  return result
}

function route(value: unknown, path: string, version: number): Route {
  const data = object(value, path)
  const currentFormat = version >= 3
  const nodes = array(data.nodes, `${path}.nodes`, (item, itemPath) => node(item, itemPath, currentFormat))
  uniqueIds(nodes, `${path}.nodes`)
  const geometry = optional(data.geometry, `${path}.geometry`, (item, itemPath) =>
    array(item, itemPath, coordinate),
  )
  if (geometry && geometry.length === 0) invalid(`${path}.geometry`, 'darf nicht leer sein.')
  const elevations = optional(data.elevations, `${path}.elevations`, (item, itemPath) =>
    array(item, itemPath, number),
  )
  const timestamps = optional(data.timestamps, `${path}.timestamps`, (item, itemPath) =>
    array(item, itemPath, timestamp),
  )
  const result: Route = {
    id: id(data.id, `${path}.id`),
    name: string(data.name, `${path}.name`),
    description: string(data.description, `${path}.description`).slice(0, 180),
    type: oneOf(data.type, ['hiking', 'cycling'], `${path}.type`),
    editable: boolean(data.editable, `${path}.editable`),
    visibility: optional(data.visibility, `${path}.visibility`, (item, itemPath) =>
      oneOf(item, VISIBILITY_STATES, itemPath),
    ),
    nodes,
    gpxType: optional(data.gpxType, `${path}.gpxType`, string),
    color: optional(data.color, `${path}.color`, string),
    customColor: optional(data.customColor, `${path}.customColor`, string),
    geometry,
    elevations,
    timestamps,
    routingState: optional(data.routingState, `${path}.routingState`, (item, itemPath) =>
      oneOf(item, ['idle', 'loading', 'ready', 'fallback'], itemPath),
    ),
    routingError: optional(data.routingError, `${path}.routingError`, string),
    routingFailures: currentFormat ? optional(data.routingFailures, `${path}.routingFailures`, (item, itemPath) => {
      const failures = array(item, itemPath, (value, failurePath) => {
        const failure = object(value, failurePath)
        const nodeId = id(failure.nodeId, `${failurePath}.nodeId`)
        if (!nodes.slice(1).some((entry) => entry.id === nodeId && entry.segmentMode !== 'straight')) {
          invalid(`${failurePath}.nodeId`, 'verweist nicht auf einen berechneten Endknoten.')
        }
        return { nodeId, message: id(failure.message, `${failurePath}.message`) }
      })
      if (new Set(failures.map((failure) => failure.nodeId)).size !== failures.length) {
        invalid(itemPath, 'enthält mehrfach vergebene Endknoten.')
      }
      return failures
    }) : undefined,
    routingSegments: currentFormat ? optional(data.routingSegments, `${path}.routingSegments`, (item, itemPath) => {
      const segments = array(item, itemPath, (value, segmentPath) => {
        const segment = object(value, segmentPath)
        const coordinates = array(segment.coordinates, `${segmentPath}.coordinates`, coordinate)
        if (coordinates.length < 2) invalid(`${segmentPath}.coordinates`, 'muss mindestens zwei Punkte enthalten.')
        const elevations = optional(segment.elevations, `${segmentPath}.elevations`, (entry, entryPath) =>
          array(entry, entryPath, number),
        )
        if (elevations && elevations.length !== coordinates.length) {
          invalid(`${segmentPath}.elevations`, 'muss zur Abschnittsgeometrie passen.')
        }
        return {
          nodeId: id(segment.nodeId, `${segmentPath}.nodeId`),
          key: id(segment.key, `${segmentPath}.key`),
          coordinates,
          elevations,
          error: optional(segment.error, `${segmentPath}.error`, id),
        }
      })
      if (new Set(segments.map((segment) => segment.nodeId)).size !== segments.length) {
        invalid(itemPath, 'enthält mehrfach vergebene Endknoten.')
      }
      return segments
    }) : undefined,
    showDistanceMarkers: optional(data.showDistanceMarkers, `${path}.showDistanceMarkers`, boolean),
    distanceMarkerMode: optional(data.distanceMarkerMode, `${path}.distanceMarkerMode`, (item, itemPath) =>
      oneOf(item, ['auto', 'manual'], itemPath),
    ),
    distanceMarkerStepKm: optional(data.distanceMarkerStepKm, `${path}.distanceMarkerStepKm`, number),
  }
  const coordinateCount = getDisplayedRouteCoordinates(result).length
  if (elevations && elevations.length !== coordinateCount) {
    invalid(`${path}.elevations`, 'muss zur Routengeometrie passen.')
  }
  if (timestamps && timestamps.length !== coordinateCount) {
    invalid(`${path}.timestamps`, 'muss zur Routengeometrie passen.')
  }
  if (version >= 7 && data.originalGpxTrack !== undefined) {
    const track = string(data.originalGpxTrack, `${path}.originalGpxTrack`)
    if (result.editable || !geometry || !matchesOriginalGpxTrack(track, geometry)) {
      invalid(`${path}.originalGpxTrack`, 'muss einen gültigen GPX-Track passend zur schreibgeschützten Route enthalten.')
    }
    result.originalGpxTrack = track
  }
  return result
}

function point(value: unknown, path: string, version: number): MapPoint {
  const data = object(value, path)
  const routeIds = version >= 4 ? array(data.routeIds, `${path}.routeIds`, id) : []
  if (new Set(routeIds).size !== routeIds.length) {
    invalid(`${path}.routeIds`, 'enthält mehrfach vergebene IDs.')
  }
  const visibility = version >= 6
    ? optional(data.visibility, `${path}.visibility`, (item, itemPath) => oneOf(item, VISIBILITY_STATES, itemPath))
    : version === 5 && optional(data.hidden, `${path}.hidden`, boolean) ? 'hidden' : undefined
  const icon = optional(data.icon, `${path}.icon`, (item, itemPath) => {
    if (!isPoiIconId(item)) return invalid(itemPath, 'enthält ein unbekanntes POI-Symbol.')
    return item
  })
  const osmReference = optional(data.osmReference, `${path}.osmReference`, (item, itemPath) => {
    const reference = object(item, itemPath)
    const osmId = number(reference.id, `${itemPath}.id`)
    if (!Number.isSafeInteger(osmId) || osmId <= 0) {
      return invalid(`${itemPath}.id`, 'muss eine positive sichere Ganzzahl sein.')
    }
    return {
      type: oneOf(reference.type, ['node', 'way', 'relation'], `${itemPath}.type`),
      id: osmId,
    }
  })
  return {
    id: id(data.id, `${path}.id`),
    name: string(data.name, `${path}.name`),
    description: string(data.description, `${path}.description`),
    coordinate: coordinate(data.coordinate, `${path}.coordinate`),
    source: oneOf(data.source, ['manual', 'poi'], `${path}.source`),
    routeIds,
    ...(visibility !== undefined ? { visibility } : {}),
    editable: optional(data.editable, `${path}.editable`, boolean),
    icon,
    ...(osmReference ? { osmReference } : {}),
  }
}

export function normalizeProject(value: unknown, onLayerFallback?: (message: string) => void): ProjectFile {
  const data = object(value, 'Projekt')
  const { version } = data
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6 && version !== PROJECT_VERSION) {
    invalid('version', 'wird nicht unterstützt.')
  }
  const routes = array(data.routes, 'routes', (item, path) => route(item, path, version))
  const points = array(data.points, 'points', (item, path) => point(item, path, version))
  uniqueIds(routes, 'routes')
  uniqueIds(points, 'points')
  const routeIds = new Set(routes.map((item) => item.id))
  points.forEach((item, index) => {
    if (item.routeIds.some((routeId) => !routeIds.has(routeId))) {
      invalid(`points[${index}].routeIds`, 'verweist auf eine nicht vorhandene Route.')
    }
  })
  const activeRouteId = string(data.activeRouteId, 'activeRouteId')
  if (
    (routes.length === 0 && activeRouteId !== '') ||
    (routes.length > 0 && !routes.some((item) => item.id === activeRouteId) &&
      !(activeRouteId === '' && routes.every((item) => item.visibility === 'hidden')))
  ) {
    invalid('activeRouteId', 'verweist nicht auf eine vorhandene Route.')
  }
  const savedLayerId = string(data.mapLayerId, 'mapLayerId')
  const mapLayerId = isPersistableLayerId(savedLayerId) ? savedLayerId : DEFAULT_LAYER_ID
  const savedOverlayIds = optional(data.mapOverlayIds, 'mapOverlayIds', (item, path) =>
    array(item, path, id),
  )
  if (savedOverlayIds && new Set(savedOverlayIds).size !== savedOverlayIds.length) {
    invalid('mapOverlayIds', 'enthält mehrfach vergebene IDs.')
  }
  const mapOverlayIds = savedOverlayIds?.filter(isPersistableOverlayId)
  const project: ProjectFile = {
    version: PROJECT_VERSION,
    name: string(data.name, 'name'),
    description: string(data.description, 'description').slice(0, 180),
    routes,
    points,
    activeRouteId,
    mapLayerId,
    ...(mapOverlayIds ? { mapOverlayIds } : {}),
  }
  const warnings: string[] = []
  if (mapLayerId !== savedLayerId) {
    const message = 'Der gespeicherte Kartenlayer ist nicht verfügbar. OpenStreetMap Carto wird verwendet.'
    console.warn(`Kartenlayer "${savedLayerId}" ist nicht verfügbar; OpenStreetMap Carto wird verwendet.`)
    warnings.push(message)
  }
  if (savedOverlayIds && mapOverlayIds && savedOverlayIds.length !== mapOverlayIds.length) {
    const unavailable = savedOverlayIds.filter((overlayId) => !isPersistableOverlayId(overlayId))
    console.warn(`Karten-Overlays nicht verfügbar: ${unavailable.join(', ')}.`)
    warnings.push('Nicht verfügbare Karten-Overlays wurden deaktiviert.')
  }
  if (warnings.length) onLayerFallback?.(warnings.join(' '))
  return project
}
