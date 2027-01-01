export type ToolMode = 'pan' | 'route' | 'straight' | 'point' | 'measure'

export type ErrorBanner = {
  title: string
  message: string
  action: 'map-retry' | 'routing-retry'
  routeId?: string
  layerId?: string
}

export type NodeSelection = { routeId: string; nodeId: string }

export type PoiSelection = { pointId: string; source: 'map' | 'list' }

export type MapMenu = {
  x: number
  y: number
  coordinate: Coordinate
  zoom: number
  node?: NodeSelection
  onRouteLine?: boolean
  keyboard: boolean
  returnFocus: () => void
}

export type PlaceSearchResult = {
  place_id: number
  display_name: string
  lat: string
  lon: string
  boundingbox?: [string, string, string, string]
  geojson?: Geometry
}
import type { Geometry } from 'geojson'
import type { Coordinate } from '../domain/routeModel'
