import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import L from 'leaflet'
import type { ErrorBanner, MapMenu, NodeSelection, PlaceSearchResult, ToolMode } from '../../app/appTypes'
import { getDisplayedRouteCoordinates, type Coordinate, type MapPoint, type ProfilePointDetails, type ProjectFile, type Route } from '../../domain/routeModel'
import type { StartSettings, Units } from '../../domain/settings'
import { useMapTileLayers } from './useMapTileLayers'
import { useMapRouteLayers } from './useMapRouteLayers'
import { routeLineDragPane, useRouteLineDrag } from './useRouteLineDrag'
import { useMapPointLayers } from './useMapPointLayers'
import { useMapDistanceMarkers } from './useMapDistanceMarkers'
import { useMapProfileMarker } from './useMapProfileMarker'
import { useMapEditingInteractions } from './useMapEditingInteractions'
import { useMapContextMenu } from './useMapContextMenu'
import { useMapMeasurement } from './useMapMeasurement'
import { useOsmPlaces } from '../../features/osm-places/useOsmPlaces'
import type { EditProject } from '../../features/project-history/useProjectHistory'

type Props = {
  project: ProjectFile
  editProject: EditProject
  setDragging: (dragging: boolean) => void
  activeRoute: Route | undefined
  layerId: string
  start: StartSettings
  units: Units
  placesDiagnostics: boolean
  mapLayerRetry: { layerId: string; sequence: number } | null
  toolMode: ToolMode
  routePropertiesOpen: boolean
  projectGeneration: number
  mapHoveredPoint: ProfilePointDetails | null
  sectionCoordinates?: Coordinate[]
  selectedNode: NodeSelection | null
  contextMenu: MapMenu | null
  setSelectedNode: Dispatch<SetStateAction<NodeSelection | null>>
  setContextMenu: Dispatch<SetStateAction<MapMenu | null>>
  setErrorBanner: Dispatch<SetStateAction<ErrorBanner | null>>
  setNotice: Dispatch<SetStateAction<string>>
  setCacheWarning: Dispatch<SetStateAction<string>>
  setSearchMessage: Dispatch<SetStateAction<string>>
  openPointEditor: (point: MapPoint, isNew: boolean, clientX: number, clientY: number) => void
  appendNode: (routeId: string | undefined, coordinate: Coordinate) => boolean
  updateNode: (routeId: string, nodeId: string, coordinate: Coordinate) => boolean
  insertNodeAtCoordinate: (routeId: string, coordinate: Coordinate, neighbors: [string, string]) => void
}

export function useLeafletMap({
  project, editProject, setDragging, activeRoute, layerId, start, units, placesDiagnostics, mapLayerRetry, toolMode, routePropertiesOpen, projectGeneration,
  mapHoveredPoint: hoveredProfilePoint, sectionCoordinates, selectedNode, contextMenu, setSelectedNode,
  setContextMenu, setErrorBanner, setNotice, setCacheWarning, setSearchMessage, openPointEditor,
  appendNode, updateNode, insertNodeAtCoordinate,
}: Props) {
  const mapContainer = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null)
  const initialView = useRef(start)
  const searchLayerRef = useRef<L.Layer | null>(null)
  const [mapScale, setMapScale] = useState({ zoom: 7, latitude: 51.1657 })
  const disposeTileLayers = useMapTileLayers({
    map: mapInstance,
    layerId,
    overlayIds: project.mapOverlayIds ?? [],
    retry: mapLayerRetry,
    setErrorBanner,
    setCacheWarning,
  })
  const {
    focusedRouteNodeRef,
    selectedNodeRef,
    pointerDownRouteNodeRef,
    activeDragCleanupRef,
    suppressNextRouteClickRef,
    suppressClickTimerRef,
    suppressRouteClick,
    clearRouteNodeFocus,
  } = useMapEditingInteractions({
    map: mapInstance,
    activeRoute,
    toolMode,
    routePropertiesOpen,
    contextMenu,
    selectedNode,
    appendNode,
    setSelectedNode,
    setContextMenu,
    setNotice,
    openPointEditor,
  })

  const bindMarkerMenu = useMapContextMenu(mapInstance, contextMenu, setContextMenu, setSelectedNode, routePropertiesOpen)
  const osmPlaces = useOsmPlaces(mapInstance, placesDiagnostics, clearRouteNodeFocus, toolMode !== 'measure', bindMarkerMenu)
  useMapMeasurement(mapInstance, toolMode, routePropertiesOpen || Boolean(contextMenu), projectGeneration)

  useMapPointLayers({
    map: mapInstance,
    project,
    editProject,
    setDragging,
    suppressClickTimerRef,
    routePropertiesOpen,
    toolMode,
    selectedNode,
    selectedNodeRef,
    focusedRouteNodeRef,
    pointerDownRouteNodeRef,
    setSelectedNode,
    bindMarkerMenu,
    setNotice,
    updateNode,
    openPointEditor,
    clearRouteNodeFocus,
    activeDragCleanupRef,
    suppressNextRouteClickRef,
  })
  const startRouteDrag = useRouteLineDrag({
    map: mapInstance, project, projectGeneration, toolMode, routePropertiesOpen, setDragging,
    activeDragCleanupRef, suppressRouteClick, insertNodeAtCoordinate, clearRouteNodeFocus,
  })
  useMapRouteLayers({
    map: mapInstance, project, sectionCoordinates, toolMode, routePropertiesOpen,
    clearRouteNodeFocus, insertNodeAtCoordinate, suppressNextRouteClickRef, startRouteDrag,
  })
  useMapDistanceMarkers({
    map: mapInstance,
    project,
    zoom: mapScale.zoom,
    latitude: mapScale.latitude,
    units,
  })
  useMapProfileMarker({
    map: mapInstance,
    activeRoute,
    activeRouteId: project.activeRouteId,
    point: hoveredProfilePoint,
  })

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return
    const map = L.map(mapContainer.current, { zoomControl: true }).setView([initialView.current.latitude, initialView.current.longitude], initialView.current.zoom)
    map.createPane('routeOverlays').style.zIndex = '300'
    map.createPane(routeLineDragPane).style.zIndex = '450'
    const updateMapScale = () => {
      setMapScale({ zoom: map.getZoom(), latitude: map.getCenter().lat })
    }
    map.on('zoomend moveend', updateMapScale)
    mapRef.current = map
    setMapInstance(map)
    updateMapScale()
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 0)
    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }))
    resizeObserver?.observe(map.getContainer())
    return () => {
      window.clearTimeout(resizeTimer)
      resizeObserver?.disconnect()
      map.off('zoomend moveend', updateMapScale)
      disposeTileLayers()
      searchLayerRef.current?.remove()
      searchLayerRef.current = null
      map.remove()
      mapRef.current = null
    }
  }, [disposeTileLayers])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const scale = L.control.scale({ position: 'bottomleft', metric: units.distance === 'km', imperial: units.distance === 'mi', maxWidth: 120 }).addTo(map)
    return () => { scale.remove() }
  }, [units.distance])

  function focusRouteOnMap(route: Route) {
    const coordinates = getDisplayedRouteCoordinates(route)
    if (coordinates.length > 1) {
      const bounds = L.latLngBounds(
        coordinates.map(([longitude, latitude]) => [latitude, longitude] as L.LatLngExpression),
      )
      mapRef.current?.fitBounds(bounds, { padding: [100, 100], animate: true, duration: 0.7 })
    } else if (coordinates.length === 1) {
      mapRef.current?.setView([coordinates[0][1], coordinates[0][0]], 13, { animate: true })
    }
  }

  function focusSearchResultOnMap(result: PlaceSearchResult) {
    const map = mapRef.current
    if (!map) return
    const latitude = Number(result.lat)
    const longitude = Number(result.lon)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setSearchMessage('Der Suchtreffer enthält keine gültigen Koordinaten.')
      return
    }

    searchLayerRef.current?.remove()
    searchLayerRef.current = null
    if (result.geojson && ['Polygon', 'MultiPolygon', 'LineString', 'MultiLineString'].includes(result.geojson.type)) {
      const layer = L.geoJSON(result.geojson, {
        style: {
          color: '#e04455',
          weight: 4,
          opacity: 0.95,
          fillColor: '#f06575',
          fillOpacity: 0.2,
        },
      }).addTo(map)
      searchLayerRef.current = layer
      map.fitBounds(layer.getBounds(), { padding: [70, 70], maxZoom: 15, animate: true })
      return
    }

    if (result.boundingbox) {
      const [south, north, west, east] = result.boundingbox.map(Number)
      if ([south, north, west, east].every(Number.isFinite) && south <= north && west <= east) {
        const bounds = L.latLngBounds([south, west], [north, east])
        if (Math.max(north - south, east - west) > 0.002) {
          searchLayerRef.current = L.rectangle(bounds, {
            color: '#e04455',
            weight: 3,
            fillColor: '#f06575',
            fillOpacity: 0.16,
          }).addTo(map)
          map.fitBounds(bounds, { padding: [70, 70], maxZoom: 15, animate: true })
          return
        }
      }
    }

    const marker = L.marker([latitude, longitude], {
      icon: L.divIcon({
        className: 'search-result-pin-wrapper',
        html: '<span class="search-result-pin"></span>',
        iconSize: [26, 34],
        iconAnchor: [13, 32],
      }),
      title: result.display_name,
    }).addTo(map)
    bindMarkerMenu(marker)
    searchLayerRef.current = marker
    map.setView([latitude, longitude], 15, { animate: true })
  }

  function clearSearchLayer() {
    searchLayerRef.current?.remove()
    searchLayerRef.current = null
  }

  const getMapView = useCallback(() => {
    const map = mapRef.current
    if (!map) return null
    const center = map.getCenter().wrap()
    return {
      latitude: Math.max(-85.05112878, Math.min(85.05112878, center.lat)),
      longitude: center.lng,
      zoom: Math.min(19, Math.max(0, map.getZoom())),
    }
  }, [])

  return {   mapContainer, map: mapInstance, focusRouteOnMap, focusSearchResultOnMap, clearSearchLayer, getMapView, mapZoom: mapScale.zoom, osmPlaces }
}
