import type { Coordinate } from '../../domain/routeModel'

// Coordinates in the normalized Web Mercator world, with x allowed outside
// [0, 1] so that an extent can cross the antimeridian.
export type ExportExtent = { left: number; top: number; right: number; bottom: number }

const MAX_LATITUDE = 85.05112878
const EARTH_CIRCUMFERENCE = 40075016.68557849
const A4_SHORT_PIXELS = 210 / 25.4 * 300
const A4_LONG_PIXELS = 297 / 25.4 * 300

export const MAX_EXPORT_IMAGE_SIDE = 16_384
export const MAX_EXPORT_IMAGE_PIXELS = 64_000_000
export const WARN_EXPORT_IMAGE_PIXELS = 16_000_000

export function normalizeMetersPerPixelDraft(value: string) {
  const normalized = value.replace(',', '.')
  return /^\d*(?:\.\d{0,2})?$/.test(normalized) ? normalized : null
}

export function parseMetersPerPixelDraft(value: string, minimum: number) {
  const normalized = value.trim().replace(',', '.')
  if (!Number.isFinite(minimum) || minimum <= 0 ||
      !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return null
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return Math.max(minimum, Math.round(parsed * 100) / 100)
}

export function projectExportCoordinate([longitude, latitude]: Coordinate): [number, number] {
  const lat = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude)) * Math.PI / 180
  return [(longitude + 180) / 360, (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2]
}

export function visibleMetersPerPixel(extent: ExportExtent, pixelWidth: number, devicePixelRatio = 1) {
  const { left, right, top, bottom } = extent
  if (![left, right, top, bottom, pixelWidth, devicePixelRatio].every(Number.isFinite) ||
      right <= left || bottom <= top || pixelWidth <= 0 || devicePixelRatio <= 0) {
    throw new RangeError('Invalid visible map dimensions')
  }
  const centerY = (top + bottom) / 2
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - 2 * centerY)))
  const groundWidth = (right - left) * EARTH_CIRCUMFERENCE * Math.cos(latitude)
  return groundWidth / (pixelWidth * devicePixelRatio)
}

export function routeExportExtent(
  coordinates: Coordinate[],
  aspect: number,
  fallback: ExportExtent,
): ExportExtent {
  if (!Number.isFinite(aspect) || aspect <= 0) throw new RangeError('Invalid export aspect ratio')
  if (!coordinates.length) return fallback
  const points = coordinates.map(projectExportCoordinate)
  for (let index = 1; index < points.length; index += 1) {
    points[index][0] += Math.round(points[index - 1][0] - points[index][0])
  }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Invalid route coordinate')
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const centerX = (minX + maxX) / 2
  const centerY = (minY + maxY) / 2
  // A point has no intrinsic extent; retain the current map's scale.
  const width = Math.max((maxX - minX) * 1.1, (maxY - minY) * 1.1 * aspect,
    maxX === minX && maxY === minY ? fallback.right - fallback.left : 0)
  const height = width / aspect
  return { left: centerX - width / 2, right: centerX + width / 2, top: centerY - height / 2, bottom: centerY + height / 2 }
}

export function exportResolution(
  extent: ExportExtent,
  maxNativeZoom: number,
  availableMetersPerPixel = 0,
) {
  const width = extent.right - extent.left
  const height = extent.bottom - extent.top
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height) ||
      !Number.isInteger(maxNativeZoom) || maxNativeZoom < 0 || maxNativeZoom > 24) {
    throw new RangeError('Invalid export extent or tile zoom')
  }
  const centerY = (extent.top + extent.bottom) / 2
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - 2 * centerY)))
  const latitudeFactor = Math.cos(latitude)
  const groundWidth = width * EARTH_CIRCUMFERENCE * latitudeFactor
  const aspect = width / height
  const a4Width = aspect >= 1 ? A4_LONG_PIXELS : A4_SHORT_PIXELS
  const a4Height = aspect >= 1 ? A4_SHORT_PIXELS : A4_LONG_PIXELS
  const fitWidth = Math.min(a4Width, a4Height * aspect)
  const nativeMinimum = EARTH_CIRCUMFERENCE * latitudeFactor / (256 * 2 ** maxNativeZoom)
  const minimum = Math.max(nativeMinimum, availableMetersPerPixel)
  return { minimum, defaultMetersPerPixel: Math.max(minimum, groundWidth / fitWidth), groundWidth, aspect }
}

export function exportImageSize(
  extent: ExportExtent,
  maxNativeZoom: number,
  requestedMetersPerPixel: number,
  availableMetersPerPixel = 0,
) {
  const resolution = exportResolution(extent, maxNativeZoom, availableMetersPerPixel)
  if (!Number.isFinite(requestedMetersPerPixel) || requestedMetersPerPixel <= 0) {
    throw new RangeError('Invalid export resolution')
  }
  const metersPerPixel = Math.max(resolution.minimum, requestedMetersPerPixel)
  const width = Math.max(1, Math.round(resolution.groundWidth / metersPerPixel))
  const height = Math.max(1, Math.round(width / resolution.aspect))
  return { width, height, metersPerPixel, minimum: resolution.minimum }
}

export function imageExportFilename(routeName: string, date: Date, suffix = '', extension = 'png') {
  let name = Array.from(routeName, (character) =>
    character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character) ? '_' : character,
  ).join('').replace(/[. ]+$/g, '').trim()
  if (!name || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = `Route_${name}`
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  return `${name}_${stamp}${suffix}.${extension}`
}
