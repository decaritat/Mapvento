import type { Coordinate, RouteType } from '../../domain/routeModel'
import type { RouteGeometry, RoutingAdapter } from '../../domain/routing'

type RoutingErrorKind =
  | 'network'
  | 'rate-limit'
  | 'authentication'
  | 'provider'
  | 'request'
  | 'invalid-response'
  | 'no-route'

export class RoutingError extends Error {
  readonly kind: RoutingErrorKind
  readonly status?: number

  constructor(
    kind: RoutingErrorKind,
    message: string,
    status?: number,
  ) {
    super(message)
    this.kind = kind
    this.status = status
    this.name = 'RoutingError'
  }
}

export const ROUTING_PROVIDER = {
  id: 'brouter',
  label: 'BRouter',
  attributionUrl: 'https://brouter.de/brouter-web/',
  endpoint: 'https://brouter.de/brouter',
  profiles: {
    hiking: 'hiking-beta',
    cycling: 'trekking',
  } satisfies Record<RouteType, string>,
} as const

export function routingProfileLabel(routeType: RouteType) {
  return `${routeType === 'hiking' ? 'Wandern' : 'Radfahren'} (${ROUTING_PROVIDER.profiles[routeType]})`
}

function httpErrorKind(status: number): RoutingErrorKind {
  if (status === 401 || status === 403) return 'authentication'
  if (status === 429) return 'rate-limit'
  if (status >= 500) return 'provider'
  return 'request'
}

function httpErrorMessage(status: number, detail: string) {
  const suffix = detail ? `: ${detail.slice(0, 160)}` : ''
  if (status === 401 || status === 403) {
    return `${ROUTING_PROVIDER.label} verweigert die Anfrage (HTTP ${status})${suffix}`
  }
  if (status === 429) {
    return `${ROUTING_PROVIDER.label} meldet ein Rate-Limit (HTTP 429). Bitte später erneut versuchen${suffix}`
  }
  if (status >= 500) {
    return `${ROUTING_PROVIDER.label} ist vorübergehend nicht verfügbar (HTTP ${status})${suffix}`
  }
  return `${ROUTING_PROVIDER.label} meldet einen Anfragefehler (HTTP ${status})${suffix}`
}

function invalidResponse() {
  return new RoutingError('invalid-response', `${ROUTING_PROVIDER.label} hat keine gültige Routingantwort geliefert.`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseGeometry(payload: unknown): RouteGeometry {
  if (!isRecord(payload) || payload.type !== 'FeatureCollection' || !Array.isArray(payload.features)) {
    throw invalidResponse()
  }
  const feature: unknown = payload.features[0]
  if (!payload.features.length) {
    throw new RoutingError('no-route', `${ROUTING_PROVIDER.label} konnte für diese Punkte keine Route finden.`)
  }
  if (!isRecord(feature) || feature.type !== 'Feature' || !isRecord(feature.geometry) ||
      feature.geometry.type !== 'LineString' || !Array.isArray(feature.geometry.coordinates)) {
    throw invalidResponse()
  }
  const coordinates: Coordinate[] = []
  const elevations: number[] = []
  for (const point of feature.geometry.coordinates) {
    if (!Array.isArray(point) || point.length < 2 || point.length > 3 || !point.every(Number.isFinite) ||
        point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90) {
      throw new RoutingError('invalid-response', `${ROUTING_PROVIDER.label} hat ungültige Koordinaten geliefert.`)
    }
    coordinates.push([point[0], point[1]])
    if (point.length === 3) elevations.push(point[2])
  }
  if (coordinates.length < 2) {
    throw new RoutingError('no-route', `${ROUTING_PROVIDER.label} konnte für diese Punkte keine Route finden.`)
  }
  return elevations.length === coordinates.length ? { coordinates, elevations } : { coordinates }
}

export const requestRouteGeometry: RoutingAdapter = async (routeType, coordinates, signal) => {
  if (coordinates.length < 2) throw new Error('Mindestens zwei Routenpunkte erforderlich')

  const params = new URLSearchParams({
    lonlats: coordinates.map(([longitude, latitude]) => `${longitude},${latitude}`).join('|'),
    profile: ROUTING_PROVIDER.profiles[routeType],
    alternativeidx: '0',
    format: 'geojson',
  })
  let response: Response
  try {
    response = await fetch(`${ROUTING_PROVIDER.endpoint}?${params.toString()}`, {
      signal,
    })
  } catch (error) {
    if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error
    throw new RoutingError(
      'network',
      `${ROUTING_PROVIDER.label} ist nicht erreichbar. Prüfe die Internetverbindung.`,
    )
  }

  if (!response.ok) {
    const message = (await response.text()).trim()
    throw new RoutingError(
      httpErrorKind(response.status),
      httpErrorMessage(response.status, message),
      response.status,
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch (error) {
    if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error
    throw invalidResponse()
  }
  return parseGeometry(payload)
}
