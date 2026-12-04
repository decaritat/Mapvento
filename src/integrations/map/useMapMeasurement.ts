import { useEffect, useLayoutEffect, useRef } from 'react'
import L from 'leaflet'
import type { ToolMode } from '../../app/appTypes'
import { formatMeasurement, measureBetween, measurementArc } from '../../domain/measurement'
import type { Coordinate } from '../../domain/routeModel'

function compassIcon(azimuth: number | null) {
  const center = 64
  const radius = 48
  const position = (angle: number, distance: number) => {
    const radians = angle * Math.PI / 180
    return [center + distance * Math.sin(radians), center - distance * Math.cos(radians)]
  }
  const ticks = Array.from({ length: 24 }, (_, index) => {
    const angle = index * 15
    const [x1, y1] = position(angle, index % 6 === 0 ? 39 : 43)
    const [x2, y2] = position(angle, radius)
    return `<path d="M ${x1} ${y1} L ${x2} ${y2}"/>`
  }).join('')
  let bearing = ''
  if (azimuth !== null) {
    const [x, y] = position(azimuth, radius)
    const [lineX, lineY] = position(azimuth, 39)
    const path = `M ${center} ${center - radius} A ${radius} ${radius} 0 ${azimuth > 180 ? 1 : 0} 1 ${x} ${y}`
    bearing = `<path class="measurement-compass-arc-halo" d="${path}"/><path class="measurement-compass-arc" d="${path}"/><path class="measurement-compass-direction" d="M ${center} ${center} L ${lineX} ${lineY}"/>`
  }
  return L.divIcon({
    className: 'measurement-compass-wrapper',
    iconSize: [128, 128],
    iconAnchor: [center, center],
    html: `<svg class="measurement-compass" viewBox="0 0 128 128" aria-hidden="true">
      <circle class="measurement-compass-face" cx="${center}" cy="${center}" r="${radius}"/>
      <g class="measurement-compass-ticks">${ticks}<path d="M ${center} ${center} V ${center - radius}"/></g>
      ${bearing}
      <text x="${center}" y="12" text-anchor="middle">N</text>
    </svg>`,
  })
}

export function useMapMeasurement(map: L.Map | null, toolMode: ToolMode, dialogOpen: boolean, projectGeneration: number) {
  const dialogOpenRef = useRef(dialogOpen)
  useLayoutEffect(() => { dialogOpenRef.current = dialogOpen }, [dialogOpen])

  useEffect(() => {
    if (!map || toolMode !== 'measure') return
    const container = map.getContainer()
    const layers = L.layerGroup().addTo(map)
    const crosshair = document.createElement('div')
    crosshair.className = 'measurement-crosshair'
    crosshair.setAttribute('aria-hidden', 'true')
    container.append(crosshair)
    const status = document.createElement('div')
    status.className = 'measurement-status'
    status.setAttribute('aria-live', 'polite')
    container.append(status)
    let start: Coordinate | null = null
    let end: Coordinate | null = null
    let preview: Coordinate | null = null
    let keyboard = false
    let mouse: L.Point | null = null

    const coordinate = (latlng: L.LatLng): Coordinate => [latlng.lng, latlng.lat]
    const draw = () => {
      layers.clearLayers()
      if (!start || !preview) {
        status.textContent = ''
        return
      }
      const arc = measurementArc(start, preview)
      const latlngs = arc.map(([lon, lat]) => L.latLng(lat, lon))
      L.polyline(latlngs, { color: '#202c38', weight: 3, dashArray: '7 5', interactive: false }).addTo(layers)
      L.marker(latlngs[0], {
        interactive: false,
        keyboard: false,
        icon: compassIcon(measureBetween(start, preview).azimuth),
      }).addTo(layers)
      for (const point of [latlngs[0], latlngs[latlngs.length - 1]]) {
        L.circleMarker(point, { color: '#fff', weight: 2, fillColor: '#202c38', fillOpacity: 1, radius: 5, interactive: false }).addTo(layers)
      }
      const { distance, bearing } = formatMeasurement(start, preview)
      L.marker(latlngs[Math.floor(latlngs.length / 2)], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'measurement-label-wrapper',
          html: `<span class="measurement-pills"><span>${distance}</span><span>${bearing}</span></span>`,
          iconSize: [0, 0],
        }),
      }).addTo(layers)
      status.textContent = `Entfernung ${distance}, Azimut ${bearing}`
    }
    const place = (point: Coordinate) => {
      if (!start || end) {
        start = point
        end = null
        preview = point
      } else {
        end = point
        preview = point
      }
      draw()
    }
    const updatePreview = () => {
      if (!start || end) return
      if (keyboard) preview = coordinate(map.getCenter())
      else if (mouse) preview = coordinate(map.containerPointToLatLng(mouse))
      draw()
    }
    const onClick = (event: L.LeafletMouseEvent) => {
      if (dialogOpenRef.current) return
      keyboard = false
      crosshair.classList.remove('visible')
      place(coordinate(event.latlng))
    }
    const onMouseMove = (event: L.LeafletMouseEvent) => {
      mouse = event.containerPoint
      keyboard = false
      crosshair.classList.remove('visible')
      updatePreview()
    }
    const onMouseOut = (event: MouseEvent) => {
      if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return
      mouse = null
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || dialogOpenRef.current || document.querySelector('[role="dialog"]')) return
      if (event.key !== 'Escape' || !start) return
      event.preventDefault()
      start = end = preview = null
      draw()
    }
    const onMapKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || dialogOpenRef.current || document.querySelector('[role="dialog"]')) return
      if (event.target !== container || !['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
      keyboard = true
      mouse = null
      crosshair.classList.add('visible')
      if (event.key === 'Enter' && !event.repeat) {
        event.preventDefault()
        place(coordinate(map.getCenter()))
      } else {
        updatePreview()
      }
    }
    map.on('click', onClick)
    map.on('mousemove', onMouseMove)
    map.on('move zoom', updatePreview)
    container.addEventListener('mouseout', onMouseOut)
    container.addEventListener('keydown', onMapKeyDown, true)
    window.addEventListener('keydown', onEscape)
    return () => {
      map.off('click', onClick)
      map.off('mousemove', onMouseMove)
      map.off('move zoom', updatePreview)
      container.removeEventListener('mouseout', onMouseOut)
      container.removeEventListener('keydown', onMapKeyDown, true)
      window.removeEventListener('keydown', onEscape)
      layers.remove()
      crosshair.remove()
      status.remove()
    }
  }, [map, toolMode, projectGeneration])
}
