import type { Coordinate } from './routeModel'

type Vector = [number, number, number]
const radians = Math.PI / 180
const earthRadiusKm = 6371

function vector([longitude, latitude]: Coordinate): Vector {
  const lat = latitude * radians
  const lon = longitude * radians
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
}

function dot(a: Vector, b: Vector) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function cross(a: Vector, b: Vector): Vector {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function length(a: Vector) {
  return Math.hypot(...a)
}

export function measureBetween(start: Coordinate, end: Coordinate) {
  const a = vector(start)
  const b = vector(end)
  const cosine = Math.max(-1, Math.min(1, dot(a, b)))
  const sine = length(cross(a, b))
  const angle = Math.atan2(sine, cosine)
  let azimuth: number | null = null
  if (sine > 1e-12) {
    const lat1 = start[1] * radians
    const lat2 = end[1] * radians
    const delta = (end[0] - start[0]) * radians
    const bearing = Math.atan2(
      Math.sin(delta) * Math.cos(lat2),
      Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(delta),
    ) / radians
    azimuth = (bearing + 360) % 360
  }
  return { distanceKm: angle * earthRadiusKm, azimuth }
}

export function measurementArc(start: Coordinate, end: Coordinate): Coordinate[] {
  const a = vector(start)
  const b = vector(end)
  const cosine = Math.max(-1, Math.min(1, dot(a, b)))
  const sine = length(cross(a, b))
  const angle = Math.atan2(sine, cosine)
  if (angle < 1e-12) return [start, start]
  let tangent: Vector = [b[0] - cosine * a[0], b[1] - cosine * a[1], b[2] - cosine * a[2]]
  let tangentLength = length(tangent)
  if (tangentLength < 1e-12) {
    const axis: Vector = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
    tangent = cross(axis, a)
    tangentLength = length(tangent)
  }
  tangent = [tangent[0] / tangentLength, tangent[1] / tangentLength, tangent[2] / tangentLength]
  const result: Coordinate[] = []
  for (let i = 0; i <= 64; i += 1) {
    const fraction = i / 64
    const c = Math.cos(angle * fraction)
    const s = Math.sin(angle * fraction)
    const point: Vector = [a[0] * c + tangent[0] * s, a[1] * c + tangent[1] * s, a[2] * c + tangent[2] * s]
    const latitude = Math.atan2(point[2], Math.hypot(point[0], point[1])) / radians
    let longitude = Math.atan2(point[1], point[0]) / radians
    const previous = result.at(-1)?.[0] ?? start[0]
    longitude += 360 * Math.round((previous - longitude) / 360)
    result.push([longitude, latitude])
  }
  return result
}

export function formatMeasurement(start: Coordinate, end: Coordinate) {
  const { distanceKm, azimuth } = measureBetween(start, end)
  const distance = distanceKm < 1
    ? `${Math.round(distanceKm * 1000).toLocaleString('de-DE')} m`
    : `${distanceKm.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`
  const bearing = azimuth === null ? '–' : `${((Math.round(azimuth * 10) % 3600) / 10).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}°`
  return { distance, bearing }
}
