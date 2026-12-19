import type { Map } from 'leaflet'
import type { Coordinate } from '../../domain/routeModel'
import { projectExportCoordinate, type ExportExtent } from '../../features/image-export/exportLayout'

export type MapExportView = {
  center: Coordinate
  extent: ExportExtent
  width: number
  height: number
  zoom: number
}

export function readMapExportView(map: Map): MapExportView {
  const bounds = map.getBounds()
  const [left, top] = projectExportCoordinate([bounds.getWest(), bounds.getNorth()])
  const [east, bottom] = projectExportCoordinate([bounds.getEast(), bounds.getSouth()])
  let right = east
  while (right <= left) right += 1
  const { lat, lng } = map.getCenter()
  const { x, y } = map.getSize()
  return { center: [lng, lat], extent: { left, top, right, bottom }, width: x, height: y, zoom: map.getZoom() }
}
