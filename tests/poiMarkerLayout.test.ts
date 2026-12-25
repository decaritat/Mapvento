import L from 'leaflet'
import { describe, expect, it, vi } from 'vitest'
import type { MapPoint } from '../src/domain/routeModel'
import { createPoiMarkerIcon, watchPoiMarkerLayout } from '../src/integrations/map/poiMarkerLayout'

describe('POI marker layout integration', () => {
  it('keeps the pictogram upright while rotating the marker and attaching the label beside it', () => {
    const point: MapPoint = {
      id: 'poi',
      name: 'Refuge',
      description: '',
      coordinate: [0, 0],
      source: 'poi',
      routeIds: [],
    }
    const html = String(createPoiMarkerIcon(point, { rotation: 90, labelSide: 'top' }).options.html)

    expect(html).toContain('transform:rotate(90deg)')
    expect(html).toContain('--poi-icon-counter-rotation:-90deg')
    expect(html).toContain('point-marker-label label-top')
  })

  it('updates placements on zoom and restores the default after a collision disappears', () => {
    const container = document.createElement('div')
    document.body.append(container)
    const map = L.map(container, { zoomControl: false }).setView([0, 0], 5)
    vi.spyOn(map, 'getSize').mockReturnValue(L.point(400, 300))
    vi.spyOn(map, 'latLngToContainerPoint').mockImplementation((value) => {
      const coordinate = L.latLng(value)
      return L.point(coordinate.lng, coordinate.lat)
    })
    const point: MapPoint = {
      id: 'poi',
      name: 'Refuge',
      description: '',
      coordinate: [0, 0],
      source: 'poi',
      routeIds: [],
    }
    const marker = L.marker([0, 0], { icon: createPoiMarkerIcon(point) }).addTo(map)
    const route = { coordinates: [[34, -24], [110, -24]] as [number, number][], width: 6 }
    const previous = new Map()
    const stopWatching = watchPoiMarkerLayout(map, [{ point, marker }], [route], previous)

    try {
      expect(marker.getElement()?.querySelector('.point-marker-label')?.classList.contains('label-left')).toBe(true)

      route.coordinates = []
      map.fire('zoomend')

      expect(marker.getElement()?.querySelector('.point-marker-label')?.classList.contains('label-right')).toBe(true)
    } finally {
      stopWatching()
      map.remove()
      container.remove()
    }
  })
})
