import L from 'leaflet'
import { escapeXml } from '../../domain/xml'
import type { Coordinate, MapPoint } from '../../domain/routeModel'
import { getPoiIcon, poiIconSvg } from './poiIcons'
import {
  choosePoiPlacements,
  poiMarkerGeometry,
  type PoiPlacement,
  type PoiRoutePath,
  type ScreenPoint,
} from './poiCollisionLayout'

export type PoiMarkerEntry = {
  point: MapPoint
  marker: L.Marker
}

export type PoiRoute = {
  coordinates: Coordinate[]
  width: number
}

export function createPoiMarkerIcon(point: MapPoint, placement: PoiPlacement = { rotation: 0, labelSide: 'right' }) {
  const icon = getPoiIcon(point.icon)
  const label = escapeXml(point.name.trim() || 'POI')
  const geometry = poiMarkerGeometry(placement.rotation)
  const placementStyle = [
    `--poi-label-left:${14 - geometry.bounds.left + 6}px`,
    `--poi-label-right:${14 + geometry.bounds.right + 6}px`,
    `--poi-label-center-x:${14 + geometry.center.x}px`,
    `--poi-label-center-y:${36 + geometry.center.y}px`,
    `--poi-label-top:${6 - geometry.bounds.top}px`,
    `--poi-label-bottom:${36 + geometry.bounds.bottom + 6}px`,
    `--poi-icon-counter-rotation:${-placement.rotation}deg`,
  ].join(';')
  return L.divIcon({
    className: 'point-marker-wrapper',
    html: `<span class="point-marker" data-rotation="${placement.rotation}" data-label-side="${placement.labelSide}" style="${placementStyle}"><span class="point-marker-artwork" style="transform:rotate(${placement.rotation}deg)"><span class="point-marker-badge"><span class="point-marker-symbol">${poiIconSvg(
      icon,
    )}</span></span></span><span class="point-marker-label label-${placement.labelSide}">${label}</span></span>`,
    iconSize: [28, 36],
    iconAnchor: [14, 36],
  })
}

function measuredLabelSize(marker: L.Marker, point: MapPoint) {
  const label = marker.getElement()?.querySelector<HTMLElement>('.point-marker-label')
  const bounds = label?.getBoundingClientRect()
  return {
    width: bounds && bounds.width > 0
      ? bounds.width
      : Math.min(224, Math.max(24, point.name.trim().length * 6.2 + 16)),
    height: bounds && bounds.height > 0 ? bounds.height : 22,
  }
}

function toScreenPoint(map: L.Map, [longitude, latitude]: Coordinate): ScreenPoint {
  const point = map.latLngToContainerPoint([latitude, longitude])
  return { x: point.x, y: point.y }
}

function samePlacement(a: PoiPlacement | undefined, b: PoiPlacement) {
  return a?.rotation === b.rotation && a.labelSide === b.labelSide
}

function isRotation(value: number): value is PoiPlacement['rotation'] {
  return value === 0 || value === 90 || value === 180 || value === 270
}

function isLabelSide(value: string | undefined): value is PoiPlacement['labelSide'] {
  return value === 'left' || value === 'right' || value === 'top' || value === 'bottom'
}

export function watchPoiMarkerLayout(
  map: L.Map,
  markers: PoiMarkerEntry[],
  routes: PoiRoute[],
  previous: Map<string, PoiPlacement>,
  isSelected: (pointId: string) => boolean = () => false,
) {
  const update = () => {
    const size = map.getSize()
    if (size.x <= 0 || size.y <= 0) return
    const visibleMarkers = markers.flatMap(({ point, marker }) => {
      const position = toScreenPoint(map, point.coordinate)
      const dimensions = measuredLabelSize(marker, point)
      const margin = Math.max(240, dimensions.width + 80)
      if (
        position.x < -margin ||
        position.x > size.x + margin ||
        position.y < -margin ||
        position.y > size.y + margin
      ) return []
      return [{
        point,
        marker,
        position,
        dimensions,
      }]
    })
    const routePaths: PoiRoutePath[] = routes
      .filter((route) => route.coordinates.length >= 2 && route.width > 0)
      .map((route) => ({
        points: route.coordinates.map((coordinate) => toScreenPoint(map, coordinate)),
        width: route.width,
      }))
    const placements = choosePoiPlacements(
      visibleMarkers.map(({ point, position, dimensions }) => ({
        id: point.id,
        x: position.x,
        y: position.y,
        labelWidth: dimensions.width,
        labelHeight: dimensions.height,
        previous: previous.get(point.id),
      })),
      routePaths,
    )
    const currentIds = new Set(markers.map(({ point }) => point.id))
    for (const id of previous.keys()) {
      if (!currentIds.has(id)) previous.delete(id)
    }
    for (const { point, marker } of visibleMarkers) {
      const placement = placements.get(point.id) ?? { rotation: 0, labelSide: 'right' }
      const current = marker.getElement()?.querySelector<HTMLElement>('.point-marker')
      const currentRotation = Number(current?.dataset.rotation)
      const rendered = current && isRotation(currentRotation) && isLabelSide(current.dataset.labelSide)
        ? { rotation: currentRotation, labelSide: current.dataset.labelSide }
        : undefined
      if (!samePlacement(rendered, placement)) {
        marker.setIcon(createPoiMarkerIcon(point, placement))
      }
      marker.getElement()?.classList.toggle('point-marker-selected', isSelected(point.id))
      previous.set(point.id, placement)
    }
  }

  update()
  map.on('zoomend moveend resize viewreset', update)
  return () => {
    map.off('zoomend moveend resize viewreset', update)
  }
}
