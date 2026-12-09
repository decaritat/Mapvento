import { describe, expect, it } from 'vitest'
import { choosePoiPlacements } from '../src/integrations/map/poiCollisionLayout'

describe('POI collision layout', () => {
  it('moves a route-overlapping label to a side that leaves the route visible', () => {
    const placements = choosePoiPlacements(
      [{ id: 'poi', x: 0, y: 0, labelWidth: 72, labelHeight: 22 }],
      [{ points: [{ x: 34, y: -24 }, { x: 110, y: -24 }], width: 6 }],
    )

    expect(placements.get('poi')).toEqual({ rotation: 0, labelSide: 'left' })
  })

  it('rotates a symbol around its fixed point when that clears a route', () => {
    const placements = choosePoiPlacements(
      [{ id: 'poi', x: 0, y: 0, labelWidth: 72, labelHeight: 22 }],
      [{ points: [{ x: 0, y: -50 }, { x: 0, y: -5 }], width: 2 }],
    )

    expect([90, 180, 270]).toContain(placements.get('poi')?.rotation)
  })

  it('coordinates colliding POIs as a group rather than retaining both default labels', () => {
    const placements = choosePoiPlacements(
      [
        { id: 'a', x: 0, y: 0, labelWidth: 72, labelHeight: 22 },
        { id: 'b', x: 70, y: 0, labelWidth: 72, labelHeight: 22 },
      ],
      [],
    )

    expect([...placements.values()].some((placement) =>
      placement.rotation !== 0 || placement.labelSide !== 'right',
    )).toBe(true)
  })

  it('handles groups where route conflicts leave different candidate counts per POI', () => {
    const placements = choosePoiPlacements(
      [
        { id: 'a', x: 0, y: 0, labelWidth: 72, labelHeight: 22 },
        { id: 'b', x: 140, y: 0, labelWidth: 72, labelHeight: 22 },
      ],
      [{ points: [{ x: 140, y: -50 }, { x: 140, y: -5 }], width: 2 }],
    )

    expect(placements.size).toBe(2)
    expect(placements.has('a')).toBe(true)
    expect(placements.has('b')).toBe(true)
  })

  it('restores the default placement when the current view has no collisions', () => {
    const placements = choosePoiPlacements(
      [{
        id: 'poi',
        x: 0,
        y: 0,
        labelWidth: 72,
        labelHeight: 22,
        previous: { rotation: 180, labelSide: 'left' },
      }],
      [],
    )

    expect(placements.get('poi')).toEqual({ rotation: 0, labelSide: 'right' })
  })
})
