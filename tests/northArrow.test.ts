// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { createNorthArrowSvg } from '../src/integrations/map/northArrow'

describe('createNorthArrowSvg', () => {
  it('creates an accessible compass-style north arrow for image export', () => {
    const svg = createNorthArrowSvg()

    expect(svg.getAttribute('width')).toBe('35')
    expect(svg.getAttribute('height')).toBe('35')
    expect(svg.getAttribute('viewBox')).toBe('0 0 40 40')
    expect(svg.getAttribute('aria-label')).toBe('Norden')
    const background = svg.querySelector('circle')!
    expect([background.getAttribute('cx'), background.getAttribute('cy'), background.getAttribute('r')]).toEqual(['20', '22', '16'])
    expect(background.getAttribute('fill')).toBe('rgba(255, 255, 255, 0.8)')
    expect(background.getAttribute('stroke')).toBe('none')
    expect(svg.firstElementChild).toBe(background)
    expect(svg.querySelectorAll('path')).toHaveLength(5)
  })
})
