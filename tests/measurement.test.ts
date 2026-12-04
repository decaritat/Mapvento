import { describe, expect, it } from 'vitest'
import { formatMeasurement, measureBetween, measurementArc } from '../src/domain/measurement'

describe('map measurement', () => {
  it('calculates spherical distances and clockwise bearings from north', () => {
    expect(measureBetween([0, 0], [1, 0]).distanceKm).toBeCloseTo(111.195, 3)
    expect(measureBetween([0, 0], [1, 0]).azimuth).toBeCloseTo(90)
    expect(measureBetween([0, 0], [0, -1]).azimuth).toBeCloseTo(180)
    expect(measureBetween([0, 0], [-1, 0]).azimuth).toBeCloseTo(270)
    expect(formatMeasurement([0, 0], [0, 0.001])).toEqual({ distance: '111 m', bearing: '0,0°' })
    expect(formatMeasurement([0, 0], [1, 0])).toEqual({ distance: '111,19 km', bearing: '90,0°' })
  })

  it('handles coincident and antipodal points without an invented azimuth', () => {
    expect(formatMeasurement([10, 20], [10, 20])).toEqual({ distance: '0 m', bearing: '–' })
    expect(measureBetween([0, 0], [180, 0]).azimuth).toBeNull()
    expect(measureBetween([0, 0], [180, 0]).distanceKm).toBeCloseTo(Math.PI * 6371)
    const arc = measurementArc([0, 0], [180, 0])
    expect(arc.every((point) => point.every(Number.isFinite))).toBe(true)
    expect(Math.abs(arc.at(-1)![0])).toBeCloseTo(180)
  })

  it('follows the short arc across the date line', () => {
    const arc = measurementArc([179, 10], [-179, 10])
    expect(arc[0][0]).toBeCloseTo(179)
    expect(arc.at(-1)![0]).toBeCloseTo(181)
    expect(arc[32][1]).toBeGreaterThan(10)
  })
})
