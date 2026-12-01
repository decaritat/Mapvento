import { describe, expect, it } from 'vitest'
import {
  exportImageSize,
  exportResolution,
  imageExportFilename,
  normalizeMetersPerPixelDraft,
  parseMetersPerPixelDraft,
  projectExportCoordinate,
  routeExportExtent,
  visibleMetersPerPixel,
} from '../src/features/image-export/exportLayout'

const view = { left: 0.4, right: 0.6, top: 0.45, bottom: 0.55 }

describe('image export layout', () => {
  it('fits a route across the antimeridian without spanning the world', () => {
    const extent = routeExportExtent([[179, 0], [-179, 1]], 2, view)
    expect(extent.right - extent.left).toBeLessThan(0.02)
    expect((extent.right - extent.left) / (extent.bottom - extent.top)).toBeCloseTo(2)
    const first = projectExportCoordinate([179, 0])
    expect(first[0]).toBeGreaterThan(extent.left)
    expect(first[0]).toBeLessThan(extent.right)
  })

  it('retains the view scale for a single point and does not change the fallback', () => {
    const extent = routeExportExtent([[10, 50]], 2, view)
    expect(extent.right - extent.left).toBeCloseTo(0.2)
    expect(extent.bottom - extent.top).toBeCloseTo(0.1)
    expect(view).toEqual({ left: 0.4, right: 0.6, top: 0.45, bottom: 0.55 })
    expect(routeExportExtent([], 2, view)).toEqual(view)
  })

  it('handles large imported geometries and rejects invalid coordinates', () => {
    const points: [number, number][] = Array.from({ length: 150_000 }, (_, i) => [i / 100_000, 50])
    expect(routeExportExtent(points, 1, view).right).toBeGreaterThan(0.5)
    expect(() => routeExportExtent([[NaN, 1]], 1, view)).toThrow()
  })

  it('fits A4 at 300 dpi and clamps detail to the tile limit', () => {
    const resolution = exportResolution(view, 19)
    const size = exportImageSize(view, 19, resolution.defaultMetersPerPixel)
    expect(size.width).toBeCloseTo(297 / 25.4 * 300, 0)
    expect(size.height / size.width).toBeCloseTo(0.5, 3)
    const clamped = exportImageSize(view, 12, 0.00001)
    expect(clamped.metersPerPixel).toBe(clamped.minimum)
    const visibleTileLimit = exportImageSize(view, 19, 0.00001, 1)
    expect(visibleTileLimit.metersPerPixel).toBeCloseTo(1)
    expect(() => exportImageSize(view, 12, 0)).toThrow()
  })

  it('matches the visible map pixel density, including device pixel ratio', () => {
    const metersPerPixel = visibleMetersPerPixel(view, 800, 2)
    const size = exportImageSize(view, 19, metersPerPixel, metersPerPixel)
    expect(size.width).toBe(1600)
    expect(size.metersPerPixel).toBeCloseTo(metersPerPixel)
    expect(() => visibleMetersPerPixel(view, 800, 0)).toThrow()
  })

  it('sanitizes filenames and adds local date and optional suffix', () => {
    expect(imageExportFilename('Trail:/North. ', new Date(2026, 0, 3), '_Stats', 'jpg'))
      .toBe('Trail__North_20260103_Stats.jpg')
    expect(imageExportFilename('CON', new Date(2026, 10, 7))).toBe('Route_CON_20261107.png')
    expect(imageExportFilename('a\u0000b', new Date(2026, 10, 7))).toBe('a_b_20261107.png')
  })

  it('keeps resolution drafts editable and commits valid values at two decimals', () => {
    expect(normalizeMetersPerPixelDraft('')).toBe('')
    expect(normalizeMetersPerPixelDraft('12,3')).toBe('12.3')
    expect(normalizeMetersPerPixelDraft('12.345')).toBeNull()
    expect(parseMetersPerPixelDraft('', 1)).toBeNull()
    expect(parseMetersPerPixelDraft('12,34', 1)).toBe(12.34)
    expect(parseMetersPerPixelDraft('0.5', 1)).toBe(1)
  })
})
