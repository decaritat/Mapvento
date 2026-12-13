import { describe, expect, it } from 'vitest'
import { combineSegments, straightSegment } from '../src/domain/routeSegments'

describe('route segments', () => {
  it('samples a straight line in the map projection and preserves its endpoints', () => {
    const coordinates = straightSegment([10, 30], [20, 70])
    const mercator = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360))
    expect(coordinates[0]).toEqual([10, 30])
    expect(coordinates.at(-1)).toEqual([20, 70])
    expect(coordinates[6][0]).toBe(15)
    expect(mercator(coordinates[6][1])).toBeCloseTo((mercator(30) + mercator(70)) / 2)
  })

  it('combines geometry without duplicate junctions and omits partial elevations', () => {
    expect(combineSegments([
      { coordinates: [[0, 0], [1, 1]], elevations: [5, 6] },
      { coordinates: [[1, 1], [2, 2]] },
    ])).toEqual({ coordinates: [[0, 0], [1, 1], [2, 2]] })
  })
})
