import { forwardRef, useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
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
import { createNorthArrowSvg } from './northArrow'
import { getPoiIcon, poiIconSvg } from './poiIcons'
import { createPoiMarkerIcon, watchPoiMarkerLayout, type PoiMarkerEntry } from './poiMarkerLayout'
import type { PoiPlacement } from './poiCollisionLayout'
import { PLACE_KINDS, placeKind, type Place, type PlaceKindId } from '../../features/osm-places/places'
import { layers, overlayLayers } from '../../domain/mapLayers'
import { routeExportExtent, type ExportExtent } from '../../features/image-export/exportLayout'
import { readMapExportView, type MapExportView } from './mapExportView'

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

type TileState = { loading: boolean; errors: number }

type CaptureTarget =
  | { ready: false }
  | { ready: true; container: HTMLDivElement; tileErrors: number }

export type MapExportPreviewHandle = {
  getCaptureTarget: () => CaptureTarget
  retryTiles: () => void
}

type Props = {
  sourceView: MapExportView | null
  project: ProjectFile
  route: Route
  layerId: string
  mode: ExportMode
  units: Units
  places: Place[]
  overlays: ExportOverlayOptions
  onViewportChange: (viewport: MapExportView | null) => void
  onTileStateChange: (state: TileState) => void
}

function exportBounds(route: Route, aspect: number, fallback: ExportExtent) {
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
  sourceView,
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
  const tileStateRef = useRef<TileState>({ loading: true, errors: 0 })
  const currentPlaceAttributionRef = useRef(false)
  const callbacksRef = useRef({ onViewportChange, onTileStateChange })
  const sourceWidth = sourceView?.width ?? 0
  const sourceHeight = sourceView?.height ?? 0
  const aspect = sourceWidth > 0 && sourceHeight > 0 ? sourceWidth / sourceHeight : 1.6
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 })
  const width = sourceWidth || frameSize.width || 900
  const height = sourceHeight || frameSize.height || 540
  const [previewScale, setPreviewScale] = useState(1)

  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const updateSize = () => {
      const frameWidth = frame.clientWidth
      const frameHeight = frame.clientHeight
      const scale = frameWidth > 0 && frameHeight > 0
        ? Math.min(frameWidth / (sourceWidth || frameWidth), frameHeight / (sourceHeight || frameHeight))
        : 1
      setFrameSize((current) => current.width === frameWidth && current.height === frameHeight
        ? current
        : { width: frameWidth, height: frameHeight })
      setPreviewScale((current) => Math.abs(current - scale) < 0.001 ? current : scale)
    }
    const observer = new ResizeObserver(updateSize)
    observer.observe(frame)
    updateSize()
    return () => observer.disconnect()
  }, [sourceWidth, sourceHeight])

  useEffect(() => {
    callbacksRef.current = { onViewportChange, onTileStateChange }
  }, [onTileStateChange, onViewportChange])

  const reportTiles = useCallback((state: TileState) => {
    tileStateRef.current = state
    callbacksRef.current.onTileStateChange(state)
  }, [])

  useImperativeHandle(ref, () => ({
    getCaptureTarget: () => {
      const container = containerRef.current
      const size = mapRef.current?.getSize()
      const { loading, errors } = tileStateRef.current
      return container && size && size.x > 0 && size.y > 0 && !loading
        ? { ready: true, container, tileErrors: errors }
        : { ready: false }
    },
    retryTiles: () => {
      const map = mapRef.current
      if (!map) return
      loadingTilesRef.current.clear()
      tileErrorsRef.current = 0
      reportTiles({ loading: true, errors: 0 })
      for (const tileLayer of tileLayersRef.current) tileLayer.redraw()
    },
  }), [reportTiles])

  const applyView = useEffectEvent((map: L.Map, fallback: ExportExtent) => {
    if (mode === 'current' && sourceView) {
      map.setView(toLatLng(sourceView.center), sourceView.zoom, { animate: false })
    } else {
      map.fitBounds(exportBounds(route, aspect, sourceView?.extent ?? fallback), { animate: false, maxZoom: 24 })
    }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const loadingTiles = loadingTilesRef.current
    const baseLayer = layers.find((layer) => layer.id === layerId) ?? layers[0]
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
    applyView(map, { left: 0.45, top: 0.45, right: 0.55, bottom: 0.55 })
    mapRef.current = map
    vectorLayerRef.current = L.layerGroup().addTo(map)

    const updateViewport = () => {
      const viewport = readMapExportView(map)
      callbacksRef.current.onViewportChange(viewport.width > 0 && viewport.height > 0 ? viewport : null)
    }
    const resetTileStatus = () => {
      tileErrorsRef.current = 0
      reportTiles({ loading: true, errors: 0 })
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
  }, [layerId, reportTiles])

  // Source resizes update the preview dimensions without resetting its chosen extent.
  const hasSourceView = sourceView !== null
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    applyView(map, readMapExportView(map).extent)
  }, [mode, route, hasSourceView])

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
        reportTiles({ loading: true, errors: 0 })
      })
      tileLayer.on('load', () => {
        loading.delete(tileLayer)
        reportTiles({
          loading: loading.size > 0,
          errors: tileErrorsRef.current,
        })
      })
      tileLayer.on('tileerror', () => {
        tileErrorsRef.current += 1
        reportTiles({
          loading: loading.size > 0,
          errors: tileErrorsRef.current,
        })
      })
      tileLayer.addTo(map)
      return tileLayer
    })
    tileLayersRef.current = tileLayers
    tileErrorsRef.current = 0
    reportTiles({ loading: true, errors: 0 })
    return () => {
      for (const tileLayer of tileLayers) {
        loading.delete(tileLayer)
        tileLayer.off()
        tileLayer.remove()
      }
      reportTiles({ loading: false, errors: 0 })
    }
  }, [layerId, project.mapOverlayIds, reportTiles])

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
          width: `${width}px`,
          height: `${height}px`,
          transform: `scale(${previewScale})`,
        }}
      />
    </div>
  )
})
