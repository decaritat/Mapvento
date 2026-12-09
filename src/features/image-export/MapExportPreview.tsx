import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import L from 'leaflet'
import type { Coordinate, ProjectFile, Route } from '../../domain/routeModel'
import { DEFAULT_ROUTE_COLOR, getDisplayedRouteCoordinates } from '../../domain/routeModel'
import {
  formatDistanceAxis,
  getAutomaticDistanceMarkerStepKm,
  getDistanceMarkers,
  isValidDistanceMarkerStepKm,
} from '../../domain/routeMetrics'
import { distanceInUnit, type Units } from '../../domain/settings'
import { formatNumber } from '../../domain/numberFormat'
import { escapeXml } from '../../domain/xml'
import { createNorthArrowSvg } from '../../integrations/map/northArrow'
import { getPoiIcon, poiIconSvg } from '../../integrations/map/poiIcons'
import { createPoiMarkerIcon, watchPoiMarkerLayout, type PoiMarkerEntry } from '../../integrations/map/poiMarkerLayout'
import type { PoiPlacement } from '../../integrations/map/poiCollisionLayout'
import { PLACE_KINDS, placeKind, type Place, type PlaceKindId } from '../osm-places/places'
import { layers, overlayLayers } from '../../domain/mapLayers'
import { projectExportCoordinate, routeExportExtent } from './exportLayout'

export type ExportMode = 'current' | 'route'

export type ExportOverlayOptions = {
  northArrow: boolean
  scale: boolean
  projectPois: boolean
  osmPlaces: boolean
  routeWaypoints: boolean
  startEnd: boolean
  distanceMarkers: boolean
  otherRoutes: boolean
}

export type ExportViewport = {
  extent: { left: number; top: number; right: number; bottom: number }
  width: number
  height: number
  zoom: number
  latitude: number
}

export type MapExportPreviewHandle = {
  getMap: () => L.Map | null
  getContainer: () => HTMLDivElement | null
  retryTiles: () => void
}

type Props = {
  sourceMap: L.Map | null
  project: ProjectFile
  route: Route
  layerId: string
  mode: ExportMode
  units: Units
  places: Place[]
  overlays: ExportOverlayOptions
  onViewportChange: (viewport: ExportViewport) => void
  onTileStateChange: (state: { loading: boolean; errors: number }) => void
}

function currentExtent(map: L.Map) {
  const bounds = map.getBounds()
  const northwest = projectExportCoordinate([bounds.getWest(), bounds.getNorth()])
  const southeast = projectExportCoordinate([bounds.getEast(), bounds.getSouth()])
  let right = southeast[0]
  while (right <= northwest[0]) right += 1
  return {
    left: northwest[0],
    top: northwest[1],
    right,
    bottom: southeast[1],
  }
}

function exportBounds(route: Route, aspect: number, fallback: ReturnType<typeof currentExtent>) {
  const extent = routeExportExtent(getDisplayedRouteCoordinates(route), aspect, fallback)
  const longitude = (x: number) => x * 360 - 180
  const latitude = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI
  return L.latLngBounds(
    [latitude(extent.bottom), longitude(extent.left)],
    [latitude(extent.top), longitude(extent.right)],
  )
}

const allPlaceKinds: PlaceKindId[] = PLACE_KINDS.map((kind) => kind.id)

function routeNodeIcon(kind: 'start' | 'end' | 'waypoint') {
  return L.divIcon({
    className: 'route-node-wrapper active',
    html: `<span class="route-node ${kind}"><span class="route-node-symbol"></span></span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  })
}

function toLatLng([longitude, latitude]: Coordinate): L.LatLngTuple {
  return [latitude, longitude]
}

export const MapExportPreview = forwardRef<MapExportPreviewHandle, Props>(function MapExportPreview({
  sourceMap,
  project,
  route,
  layerId,
  mode,
  units,
  places,
  overlays,
  onViewportChange,
  onTileStateChange,
}, ref) {
  const frameRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const vectorLayerRef = useRef<L.LayerGroup | null>(null)
  const poiPlacementsRef = useRef(new Map<string, PoiPlacement>())
  const tileLayersRef = useRef<L.TileLayer[]>([])
  const loadingTilesRef = useRef<Set<L.TileLayer>>(new Set())
  const tileErrorsRef = useRef(0)
  const currentPlaceAttributionRef = useRef(false)
  const propsRef = useRef({ sourceMap, route, mode, layerId })
  const callbacksRef = useRef({ onViewportChange, onTileStateChange })
  const [logicalSize, setLogicalSize] = useState(() => {
    const size = sourceMap?.getSize()
    return size && size.x > 0 && size.y > 0
      ? { width: size.x, height: size.y }
      : { width: 900, height: 540 }
  })
  const [previewScale, setPreviewScale] = useState(1)

  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const updateSize = () => {
      const sourceSize = sourceMap?.getSize()
      const width = sourceSize && sourceSize.x > 0
        ? Math.round(sourceSize.x)
        : frame.clientWidth || 900
      const height = sourceSize && sourceSize.y > 0
        ? Math.round(sourceSize.y)
        : frame.clientHeight || 540
      const frameWidth = frame.clientWidth
      const frameHeight = frame.clientHeight
      const scale = frameWidth > 0 && frameHeight > 0
        ? Math.min(frameWidth / width, frameHeight / height)
        : 1
      setLogicalSize((current) => current.width === width && current.height === height
        ? current
        : { width, height })
      setPreviewScale((current) => Math.abs(current - scale) < 0.001 ? current : scale)
    }
    const observer = new ResizeObserver(updateSize)
    observer.observe(frame)
    if (sourceMap) observer.observe(sourceMap.getContainer())
    updateSize()
    return () => observer.disconnect()
  }, [sourceMap])

  useEffect(() => {
    propsRef.current = { sourceMap, route, mode, layerId }
  }, [layerId, mode, route, sourceMap])

  useEffect(() => {
    callbacksRef.current = { onViewportChange, onTileStateChange }
  }, [onTileStateChange, onViewportChange])

  useImperativeHandle(ref, () => ({
    getMap: () => mapRef.current,
    getContainer: () => containerRef.current,
    retryTiles: () => {
      const map = mapRef.current
      if (!map) return
      loadingTilesRef.current.clear()
      tileErrorsRef.current = 0
      callbacksRef.current.onTileStateChange({ loading: true, errors: 0 })
      for (const tileLayer of tileLayersRef.current) tileLayer.redraw()
    },
  }), [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const loadingTiles = loadingTilesRef.current
    const initial = propsRef.current
    const initialSize = initial.sourceMap?.getSize()
    const aspect = initialSize && initialSize.y > 0 ? initialSize.x / initialSize.y : 1.6
    const fallback = initial.sourceMap ? currentExtent(initial.sourceMap) : {
      left: 0.45,
      top: 0.45,
      right: 0.55,
      bottom: 0.55,
    }
    const baseLayer = layers.find((layer) => layer.id === initial.layerId) ?? layers[0]
    const map = L.map(container, {
      attributionControl: true,
      zoomControl: false,
      zoomSnap: 0,
      maxZoom: baseLayer.maxNativeZoom,
      preferCanvas: false,
      fadeAnimation: false,
      zoomAnimation: false,
      markerZoomAnimation: false,
    })
    map.attributionControl?.setPrefix(false)
    if (initial.mode === 'current' && initial.sourceMap) {
      map.setView(initial.sourceMap.getCenter(), initial.sourceMap.getZoom(), { animate: false })
    } else {
      map.fitBounds(exportBounds(initial.route, aspect, fallback), { animate: false, maxZoom: 24 })
    }
    mapRef.current = map
    vectorLayerRef.current = L.layerGroup().addTo(map)

    const updateViewport = () => {
      const size = map.getSize()
      if (size.x <= 0 || size.y <= 0) return
      const center = map.getCenter()
      callbacksRef.current.onViewportChange({
        extent: currentExtent(map),
        width: size.x,
        height: size.y,
        zoom: map.getZoom(),
        latitude: center.lat,
      })
    }
    const resetTileStatus = () => {
      tileErrorsRef.current = 0
      callbacksRef.current.onTileStateChange({ loading: true, errors: 0 })
      updateViewport()
    }
    map.on('moveend zoomend resize', updateViewport)
    map.on('moveend zoomend', resetTileStatus)
    updateViewport()
    const sizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false })
      updateViewport()
    })
    sizeObserver.observe(container)

    const refreshSize = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false })
      updateViewport()
    })

    return () => {
      window.cancelAnimationFrame(refreshSize)
      sizeObserver.disconnect()
      map.off('moveend zoomend resize', updateViewport)
      map.off('moveend zoomend', resetTileStatus)
      map.remove()
      mapRef.current = null
      vectorLayerRef.current = null
      tileLayersRef.current = []
      loadingTiles.clear()
      currentPlaceAttributionRef.current = false
    }
  }, [layerId])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const sourceSize = sourceMap?.getSize()
    const aspect = sourceSize && sourceSize.y > 0 ? sourceSize.x / sourceSize.y : 1.6
    const fallback = sourceMap ? currentExtent(sourceMap) : currentExtent(map)
    if (mode === 'current' && sourceMap) {
      map.setView(sourceMap.getCenter(), sourceMap.getZoom(), { animate: false })
    } else {
      map.fitBounds(exportBounds(route, aspect, fallback), { animate: false, maxZoom: 24 })
    }
  }, [mode, route, sourceMap])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const baseLayer = layers.find((layer) => layer.id === layerId) ?? layers[0]
    const selectedLayers = [
      baseLayer,
      ...overlayLayers.filter((layer) => project.mapOverlayIds?.includes(layer.id)),
    ]
    const loading = loadingTilesRef.current
    const tileLayers = selectedLayers.map((layer) => {
      const tileLayer = L.tileLayer(layer.tiles, {
        attribution: layer.attribution,
        maxNativeZoom: layer.maxNativeZoom,
        maxZoom: 24,
        updateWhenIdle: true,
        updateWhenZooming: false,
        keepBuffer: 0,
      })
      tileLayer.on('loading', () => {
        loading.add(tileLayer)
        callbacksRef.current.onTileStateChange({ loading: true, errors: 0 })
      })
      tileLayer.on('load', () => {
        loading.delete(tileLayer)
        callbacksRef.current.onTileStateChange({
          loading: loading.size > 0,
          errors: tileErrorsRef.current,
        })
      })
      tileLayer.on('tileerror', () => {
        tileErrorsRef.current += 1
        callbacksRef.current.onTileStateChange({
          loading: loading.size > 0,
          errors: tileErrorsRef.current,
        })
      })
      tileLayer.addTo(map)
      return tileLayer
    })
    tileLayersRef.current = tileLayers
    tileErrorsRef.current = 0
    callbacksRef.current.onTileStateChange({ loading: true, errors: 0 })
    return () => {
      for (const tileLayer of tileLayers) {
        loading.delete(tileLayer)
        tileLayer.off()
        tileLayer.remove()
      }
      callbacksRef.current.onTileStateChange({ loading: false, errors: 0 })
    }
  }, [layerId, project.mapOverlayIds])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const scaleControl = overlays.scale
      ? L.control.scale({
        position: 'bottomleft',
        metric: units.distance === 'km',
        imperial: units.distance === 'mi',
        maxWidth: 140,
      }).addTo(map)
      : null
    const northControl = overlays.northArrow
      ? new L.Control({ position: 'topleft' })
      : null
    if (northControl) {
      northControl.onAdd = () => {
        const element = L.DomUtil.create('div', 'image-export-north-arrow leaflet-control')
        element.setAttribute('aria-label', 'Norden')
        element.append(createNorthArrowSvg())
        return element
      }
      northControl.addTo(map)
    }
    const attributionControl = map.attributionControl
    if (attributionControl && overlays.osmPlaces && places.length && !currentPlaceAttributionRef.current) {
      attributionControl.addAttribution('Place data: OpenStreetMap contributors &middot; Overpass API')
      currentPlaceAttributionRef.current = true
    } else if (attributionControl && (!overlays.osmPlaces || !places.length) && currentPlaceAttributionRef.current) {
      attributionControl.removeAttribution('Place data: OpenStreetMap contributors &middot; Overpass API')
      currentPlaceAttributionRef.current = false
    }
    return () => {
      scaleControl?.remove()
      northControl?.remove()
    }
  }, [overlays.northArrow, overlays.osmPlaces, overlays.scale, places.length, units])

  useEffect(() => {
    const map = mapRef.current
    const vectorLayer = vectorLayerRef.current
    if (!map || !vectorLayer) return
    vectorLayer.clearLayers()
    const poiMarkers: PoiMarkerEntry[] = []

    const addRoute = (shownRoute: Route, active: boolean) => {
      const coordinates = getDisplayedRouteCoordinates(shownRoute)
      if (coordinates.length < 2) return
      const latLngs = coordinates.map(toLatLng)
      const color = shownRoute.color ?? DEFAULT_ROUTE_COLOR
      L.polyline(latLngs, {
        color: '#111820',
        weight: active ? 7 : 6,
        opacity: active ? 0.9 : 0.65,
        smoothFactor: 0.5,
      }).addTo(vectorLayer)
      L.polyline(latLngs, {
        color,
        weight: active ? 4 : 3,
        opacity: active ? 1 : 0.9,
        smoothFactor: 0.5,
      }).addTo(vectorLayer)

      if (active && overlays.startEnd) {
        const start = shownRoute.nodes[0]
        const end = shownRoute.nodes.length > 1 ? shownRoute.nodes[shownRoute.nodes.length - 1] : undefined
        if (start) {
          L.marker(toLatLng(start.coordinate), {
            icon: routeNodeIcon('start'),
            interactive: false,
            keyboard: false,
          }).addTo(vectorLayer)
        }
        if (end) {
          L.marker(toLatLng(end.coordinate), {
            icon: routeNodeIcon('end'),
            interactive: false,
            keyboard: false,
          }).addTo(vectorLayer)
        }
      }
      if (active && overlays.routeWaypoints) {
        shownRoute.nodes.slice(1, -1).forEach((node) => {
          L.marker(toLatLng(node.coordinate), {
            icon: routeNodeIcon('waypoint'),
            interactive: false,
            keyboard: false,
          }).addTo(vectorLayer)
        })
      }
    }

    if (overlays.otherRoutes) {
      for (const otherRoute of project.routes) {
        if (otherRoute.id !== route.id) addRoute(otherRoute, false)
      }
    }
    addRoute(route, true)

    if (overlays.projectPois) {
      for (const point of project.points) {
        if (point.source !== 'poi') continue
        const marker = L.marker(toLatLng(point.coordinate), {
          icon: createPoiMarkerIcon(point),
          interactive: false,
          keyboard: false,
        }).addTo(vectorLayer)
        poiMarkers.push({ point, marker })
      }
    }

    if (overlays.osmPlaces) {
      for (const place of places) {
        const coordinate: Coordinate = [place.longitude, place.latitude]
        if (!map.getBounds().contains(toLatLng(coordinate))) continue
        const kind = placeKind(place, allPlaceKinds)
        if (!kind) continue
        const icon = getPoiIcon(kind.icon)
        L.marker(toLatLng(coordinate), {
          icon: L.divIcon({
            className: 'osm-place-marker-wrapper',
            html: `<span class="osm-place-marker">${poiIconSvg(icon)}</span>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
          interactive: false,
          keyboard: false,
        }).addTo(vectorLayer)
      }
    }

    if (overlays.distanceMarkers) {
      const stepKm = route.distanceMarkerMode === 'manual'
        ? route.distanceMarkerStepKm
        : getAutomaticDistanceMarkerStepKm(map.getZoom(), map.getCenter().lat)
      if (isValidDistanceMarkerStepKm(stepKm)) {
        for (const distanceMarker of getDistanceMarkers(route, stepKm)) {
          const displayDistance = distanceInUnit(distanceMarker.distance, units.distance)
          const label = `${displayDistance < 1 ? formatNumber(displayDistance, 0, 2) : formatDistanceAxis(displayDistance)} ${units.distance}`
          L.marker(toLatLng(distanceMarker.coordinate), {
            icon: L.divIcon({
              className: 'distance-marker-wrapper active',
              html: `<span class="distance-marker-label">${escapeXml(label)}</span>`,
              iconAnchor: [28, 11],
              iconSize: [56, 22],
            }),
            interactive: false,
            keyboard: false,
            title: label,
            zIndexOffset: 500,
          }).addTo(vectorLayer)
        }
      }
    }

    return watchPoiMarkerLayout(
      map,
      poiMarkers,
      [
        ...(overlays.otherRoutes
          ? project.routes
            .filter((shownRoute) => shownRoute.id !== route.id)
            .map((shownRoute) => ({
              coordinates: getDisplayedRouteCoordinates(shownRoute),
              width: 6,
            }))
          : []),
        { coordinates: getDisplayedRouteCoordinates(route), width: 7 },
      ],
      poiPlacementsRef.current,
    )
  }, [mode, overlays, places, project, route, units])

  const sourceSize = sourceMap?.getSize()
  const aspect = sourceSize && sourceSize.y > 0 ? sourceSize.x / sourceSize.y : 1.6
  const maxWidth = Math.min(900, 540 * aspect)
  return (
    <div
      ref={frameRef}
      className="image-export-map-frame"
      style={{ width: `min(100%, ${maxWidth}px)`, aspectRatio: String(aspect) }}
    >
      <div
        ref={containerRef}
        className="image-export-map-preview"
        style={{
          width: `${logicalSize.width}px`,
          height: `${logicalSize.height}px`,
          transform: `scale(${previewScale})`,
        }}
      />
    </div>
  )
})
