import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { isTauri } from '@tauri-apps/api/core'
import { useLeafletMap } from '../integrations/map/useLeafletMap'
import './App.css'
import AboutDialog from '../components/about/AboutDialog'
import { CacheDialog } from '../components/cache/CacheDialog'
import { ProjectHeader } from '../components/project/ProjectHeader'
import { RouteList } from '../components/routes/RouteList'
import { ImageExportDialog } from '../features/image-export/ImageExportDialog'
import { RouteEditor } from '../components/routes/RouteEditor'
import { RouteCreationDialog } from '../components/routes/RouteCreationDialog'
import { RouteSplitDialog } from '../components/routes/RouteSplitDialog'
import { canSplitRoute, mapSplitDistance, splitRoute, type SplitOptions } from '../domain/routeSplit'
import { rangeDistance } from '../components/elevation-profile/useProfileRange'
import { PointEditor } from '../components/points/PointEditor'
import { PoiList } from '../components/points/PoiList'
import { MapToolbar } from '../components/map/MapToolbar'
import { MapContextMenu } from '../components/map/MapContextMenu'
import { useOnlineMaps } from '../features/online-maps/useOnlineMaps'
import { ElevationProfile } from '../components/elevation-profile/ElevationProfile'
import { useRouteProfile } from '../components/elevation-profile/useRouteProfile'
import { SettingsDialog } from '../components/settings/SettingsDialog'
import { UpdateDialog } from '../components/update/UpdateDialog'
import { ExitDialog } from '../components/exit/ExitDialog'
import { distanceInUnit, readSettings, SETTINGS_KEY, type Settings } from '../domain/settings'
import { formatNumberInput } from '../domain/numberFormat'
import { tileDiagnostics } from '../integrations/map/tileDiagnostics'
import { openExternalUrl } from '../integrations/desktop/externalUrl'
import { getAppVersion } from '../integrations/desktop/appVersion'
import {
  configureApplicationLogging,
  setApplicationLoggingErrorHandler,
  takeApplicationLogError,
} from '../integrations/desktop/applicationLogging'
import { checkForUpdate, type AvailableUpdate } from '../features/update-check/updateCheck'
import { requestRouteGeometry, ROUTING_PROVIDER } from '../features/route-routing/brouter'
import {
  getDisplayedRouteCoordinates,
  type Coordinate,
  type MapPoint,
  type ProfilePointDetails,
  type Route,
  type RouteSegmentMode,
} from '../domain/routeModel'
import {
  coordinateAtDistance,
  isValidDistanceMarkerStepKm,
  selectedRoutePointDetails,
  DISTANCE_MARKER_MAX_STEP_KM,
  DISTANCE_MARKER_MIN_STEP_KM,
} from '../domain/routeMetrics'
import { initialProject } from '../domain/project'
import { editRouteWaypoints, moveRoute, type WaypointEdit } from '../domain/routeEditing'
import { removePoiRouteAssignments, setPoiRouteAssignment } from '../domain/poiAssignments'
import { nextVisibility } from '../domain/visibility'
import { withRoutingInputs } from '../domain/routeSegments'
import { remainingActiveRoute, type HistoryDirection } from '../domain/projectHistory'
import { useProjectHistory } from '../features/project-history/useProjectHistory'
import { HistoryControls } from '../features/project-history/HistoryControls'
import { useProjectFiles } from '../features/project-files/useProjectFiles'
import { GpxExportDialog } from '../features/project-files/GpxExportDialog'
import { lacksOriginalGpxTrack } from '../domain/gpx'
import { uid } from '../domain/uid'
import {
  copyRoute as copyRouteInProject,
  createRouteCopyNumbers,
  rememberRouteCopyName,
  routeCopyName,
} from '../domain/routeCopy'
import { createPoiDraftFromOsmPlace } from '../features/osm-places/poiDraft'
import type { Place } from '../features/osm-places/places'
import type { ErrorBanner, MapMenu, NodeSelection, PoiSelection, ToolMode } from './appTypes'
import { useRouteRouting } from '../features/route-routing/useRouteRouting'
import { usePlaceSearch } from '../features/geocoding/usePlaceSearch'
import { useDesktopExit } from '../features/desktop-exit/useDesktopExit'
import { useNotifications } from '../features/notifications/useNotifications'
import {
  getPoiIcon,
} from '../integrations/map/poiIcons'

function StatusBanner({
  title,
  message,
  actionLabel,
  onAction,
  onClose,
}: {
  title: string
  message: string
  actionLabel: string
  onAction: () => void
  onClose: () => void
}) {
  return (
    <div className="status-banner" role="alert">
      <button
        type="button"
        className="status-banner-close"
        aria-label="Fehlermeldung schließen"
        title="Fehlermeldung schließen"
        onClick={onClose}
      >
        ×
      </button>
      <strong>{title}</strong>
      <span>{message}</span>
      <button type="button" className="status-banner-action" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  )
}

function App() {
  const [initial] = useState(() => {
    const stored = readSettings(localStorage)
    return {
      project: stored.saved ? { ...initialProject, mapLayerId: stored.settings.start.layerId, mapOverlayIds: stored.settings.start.overlayIds } : initialProject,
      settings: stored.settings,
      warning: stored.warning,
    }
  })
  const { project, setProject, editProject, applyProjectEdit, replaceProject, navigate, restoration, undoLabel, redoLabel } =
    useProjectHistory(initial.project)
  const [dragging, setDragging] = useState(false)
  const [settings, setSettings] = useState(initial.settings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [sidebarView, setSidebarView] = useState<'routes' | 'pois'>('routes')
  const [editingProjectName, setEditingProjectName] = useState(false)
  const [projectNameDraft, setProjectNameDraft] = useState('')
  const [projectDescriptionDraft, setProjectDescriptionDraft] = useState('')
  const projectDraftRef = useRef({ editingProjectName, projectNameDraft, projectDescriptionDraft })
  useLayoutEffect(() => {
    projectDraftRef.current = { editingProjectName, projectNameDraft, projectDescriptionDraft }
  }, [editingProjectName, projectNameDraft, projectDescriptionDraft])
  const [toolMode, setToolMode] = useState<ToolMode>('route')
  const [projectGeneration, setProjectGeneration] = useState(0)
  const routeCopyNumbers = useRef(createRouteCopyNumbers(project.routes))
  const [routeCreationDialogOpen, setRouteCreationDialogOpen] = useState(false)
  const [routeCreationMode, setRouteCreationMode] = useState<'new' | 'gpx'>('new')
  const [imageExportRoute, setImageExportRoute] = useState<Route | null>(null)
  const [gpxExport, setGpxExport] = useState<{ routeId?: string; restoreFocus?: HTMLElement | null } | null>(null)
  const [elevationExpanded, setElevationExpanded] = useState(false)
  const { notice, setNotice, problems, reportProblem, dismissProblem } = useNotifications(initial.warning)
  useEffect(() => {
    setApplicationLoggingErrorHandler((message) => reportProblem(`Mapvento-Logging: ${message}`))
    return () => setApplicationLoggingErrorHandler(() => {})
  }, [reportProblem])
  useEffect(() => {
    let active = true
    void configureApplicationLogging(settings.developer.applicationLogging)
      .catch((error: unknown) => {
        if (active) reportProblem(`Mapvento-Logging: Logging konnte nicht aktiviert werden: ${String(error)}`)
      })
    return () => { active = false }
  }, [settings.developer.applicationLogging, reportProblem])
  useEffect(() => {
    if (!isTauri() || !settings.developer.applicationLogging) return
    const timer = window.setInterval(() => {
      void takeApplicationLogError()
        .then((error) => { if (error) reportProblem(`Mapvento-Logging: ${error}`) })
        .catch((error: unknown) => reportProblem(`Mapvento-Logging: Status konnte nicht gelesen werden: ${String(error)}`))
    }, 2000)
    return () => window.clearInterval(timer)
  }, [settings.developer.applicationLogging, reportProblem])
  const [cacheWarning, setCacheWarning] = useState('')
  const [errorBanner, setErrorBanner] = useState<ErrorBanner | null>(null)
  const [mapLayerRetry, setMapLayerRetry] = useState<{ layerId: string; sequence: number } | null>(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [cacheOpen, setCacheOpen] = useState(false)
  const [projectChangeDialogOpen, setProjectChangeDialogOpen] = useState(false)
  const [projectChangeDescription, setProjectChangeDescription] = useState('')
  const projectChangeChoiceRef = useRef<((choice: 'save' | 'discard' | 'cancel') => void) | null>(null)
  const [contextMenu, setContextMenu] = useState<MapMenu | null>(null)
  const [split, setSplit] = useState<{
    route: Route; distance: number; trigger: HTMLElement | null; marker: { routeId: string; coordinate: Coordinate }
  } | null>(null)
  const { openOnlineMap, failure: mapLinkFailure, dismissFailure: dismissMapLinkFailure } = useOnlineMaps()
  const [layerId, setLayerId] = useState(initial.project.mapLayerId)
  const [openRouteMenu, setOpenRouteMenu] = useState<{
    routeId: string
    top: number
    left: number
    focusLast?: boolean
  } | null>(null)
  const [routeEditor, setRouteEditor] = useState<{
    routeId: string
    draft: Route
    top: number
    left: number
    restoreFocus: HTMLElement | null
  } | null>(null)
  const [pointEditor, setPointEditor] = useState<{
    pointId: string
    draft: MapPoint
    isNew: boolean
    top: number
    left: number
  } | null>(null)
  const [selectedNode, setSelectedNode] = useState<NodeSelection | null>(null)
  const [selectedPoi, setSelectedPoi] = useState<PoiSelection | null>(null)
  const [hoveredProfilePoint, setHoveredProfilePoint] = useState<ProfilePointDetails | null>(null)
  const [poiIconPickerOpen, setPoiIconPickerOpen] = useState(false)
  const importInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const projectDescriptionInput = useRef<HTMLTextAreaElement>(null)
  const routeMenuRef = useRef<HTMLDivElement>(null)
  const routeMenuPopoverRef = useRef<HTMLDivElement>(null)
  const routeMenuButtonRef = useRef<HTMLButtonElement>(null)
  const routeCardRefs = useRef(new Map<string, HTMLDivElement>())
  const activeRouteIdForPoi = useRef(project.activeRouteId)
  useLayoutEffect(() => {
    activeRouteIdForPoi.current = project.activeRouteId
  }, [project.activeRouteId])

  useLayoutEffect(() => {
    const textarea = projectDescriptionInput.current
    if (!textarea || typeof CSS === 'undefined' || CSS.supports('field-sizing', 'content')) return
    const resize = () => {
      textarea.style.height = 'auto'
      const { borderTopWidth, borderBottomWidth } = getComputedStyle(textarea)
      const border = parseFloat(borderTopWidth) + parseFloat(borderBottomWidth)
      textarea.style.height = `${Math.ceil(textarea.scrollHeight + border) + 1}px`
    }
    resize()
    if (typeof ResizeObserver === 'undefined') return
    let width = textarea.clientWidth
    const observer = new ResizeObserver(() => {
      if (width === textarea.clientWidth) return
      width = textarea.clientWidth
      resize()
    })
    observer.observe(textarea)
    return () => observer.disconnect()
  }, [editingProjectName, projectDescriptionDraft, project.description, sidebarCollapsed])

  useEffect(() => {
    if (!initial.settings.general.checkForUpdates) return
    const controller = new AbortController()
    void getAppVersion()
      .then((currentVersion) => checkForUpdate(currentVersion, controller.signal))
      .then((update) => { if (update && !controller.signal.aborted) setAvailableUpdate(update) })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.warn('Nach Updates konnte nicht gesucht werden.', error)
      })
    return () => controller.abort()
  }, [initial.settings.general.checkForUpdates])

  useEffect(() => {
    if (openRouteMenu) {
      const items = routeMenuPopoverRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
      const item = openRouteMenu.focusLast ? items?.item(items.length - 1) : items?.item(0)
      item?.focus()
    }
  }, [openRouteMenu])

  useEffect(() => {
    if (!openRouteMenu) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        !routeMenuRef.current?.contains(target) &&
        !routeMenuPopoverRef.current?.contains(target)
      ) {
        setOpenRouteMenu(null)
      }
    }
    window.addEventListener('pointerdown', closeOnOutsideClick)
    return () => window.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [openRouteMenu])

  useEffect(() => {
    if (!isTauri()) return
    const handleLinkClick = (event: globalThis.MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest('a')
      if (target && target.href && /^https?:\/\//i.test(target.href)) {
        event.preventDefault()
        openExternalUrl(target.href)
      }
    }
    document.addEventListener('click', handleLinkClick)
    return () => {
      document.removeEventListener('click', handleLinkClick)
    }
  }, [])

  const activeRoute = project.routes.find((route) => route.id === project.activeRouteId)
  if (selectedPoi && !project.points.some((point) => point.id === selectedPoi.pointId)) setSelectedPoi(null)
  if (selectedNode && (selectedNode.routeId !== activeRoute?.id ||
      !activeRoute.nodes.some((node) => node.id === selectedNode.nodeId))) setSelectedNode(null)
  const profile = useRouteProfile(activeRoute, elevationExpanded)
  const routePropertiesOpen = Boolean(routeEditor || pointEditor)
  const selectedPointDetails = useMemo(() => {
    if (!selectedNode) return null
    const route = project.routes.find((route) => route.id === selectedNode.routeId)
    return route ? selectedRoutePointDetails(route, selectedNode.nodeId) : null
  }, [project.routes, selectedNode])
  const activeSelectedPointDetails =
    selectedPointDetails && selectedNode?.routeId === activeRoute?.id ? selectedPointDetails : null
  const activeHoveredProfilePoint =
    hoveredProfilePoint && hoveredProfilePoint.routeId === activeRoute?.id
      ? hoveredProfilePoint
      : null
  const profilePointDetails = activeHoveredProfilePoint ?? activeSelectedPointDetails
  const retryRouteRouting = useRouteRouting(project, setProject, requestRouteGeometry, {
    onSuccess: (routeId) => {
      setErrorBanner((current) =>
        current?.action === 'routing-retry' && current.routeId === routeId ? null : current,
      )
      setNotice('Route aktualisiert.')
    },
    onFailure: (routeId, message) => {
      setErrorBanner({
        title: 'Routing fehlgeschlagen',
        message: `${message} Die direkte Verbindung bleibt als Fallback sichtbar.`,
        action: 'routing-retry',
        routeId,
      })
    },
  }, projectGeneration, restoration)

  const bannerRoute = errorBanner?.action === 'routing-retry'
    ? project.routes.find((route) => route.id === errorBanner.routeId)
    : undefined
  const visibleErrorBanner = errorBanner?.action === 'routing-retry' &&
    (bannerRoute?.routingState !== 'fallback' || !bannerRoute.routingError)
    ? null
    : errorBanner

  function activateToolMode(mode: ToolMode) {
    if (mode !== toolMode) setSelectedPoi(null)
    setToolMode(mode)
    setNotice(
      mode === 'pan'
        ? 'Karte verschieben; Routen und Punkte bleiben unverändert.'
        : mode === 'route'
          ? 'Klicke auf die Karte, um einen Routenpunkt zu setzen.'
          : mode === 'straight'
            ? 'Klicke auf die Karte, um eine gerade Verbindung zu setzen.'
            : mode === 'point'
              ? 'Klicke auf die Karte, um einen Punkt oder POI zu setzen.'
              : 'Klicke auf die Karte, um zwei Punkte zu messen.',
    )
  }

  const openPointEditor = useCallback((point: MapPoint, isNew: boolean, clientX: number, clientY: number) => {
    if (isNew) setSelectedPoi(null)
    const dialogWidth = Math.min(390, window.innerWidth - 16)
    const dialogHeight = Math.min(600, window.innerHeight - 16)
    const gap = 18
    const left =
      clientX + gap + dialogWidth <= window.innerWidth - 8
        ? clientX + gap
        : Math.max(8, clientX - dialogWidth - gap)
    const top = Math.min(
      Math.max(8, clientY - 54),
      Math.max(8, window.innerHeight - dialogHeight - 8),
    )
    setPoiIconPickerOpen(false)
    const draft = isNew
      ? {
          ...point,
          routeIds: activeRouteIdForPoi.current ? [activeRouteIdForPoi.current] : [],
        }
      : point
    setPointEditor({
      pointId: point.id,
      draft,
      isNew,
      top,
      left,
    })
  }, [])

  function closePointEditor() {
    setPointEditor(null)
    setSelectedPoi(null)
  }

  const createPoiFromOsm = useCallback((place: Place, clientX: number, clientY: number) => {
    if (routeEditor) {
      setNotice('Schließe zuerst den geöffneten Routen-Editor.')
      return false
    }
    if (pointEditor && !window.confirm('Ungespeicherte Eingaben im POI-Editor verwerfen und einen OSM-POI vorbereiten?')) {
      return false
    }
    openPointEditor(createPoiDraftFromOsmPlace(place, uid('point')), true, clientX, clientY)
    return true
  }, [openPointEditor, pointEditor, routeEditor, setNotice])

  const commitWaypointEdit = useCallback((routeId: string | undefined, edit: WaypointEdit) => {
    const editingRoute = toolMode === 'route' || toolMode === 'straight'
    let rejectionNotice: string | undefined
    let successNotice: string | undefined
    const accepted = applyProjectEdit((current) => {
      const result = editingRoute ? editRouteWaypoints(current, routeId, edit) : { status: 'unavailable' as const }
      if (result.status !== 'changed') {
        if (result.status === 'unchanged') return
        if (edit.kind === 'append') {
          rejectionNotice = result.status === 'hidden'
            ? 'Die aktive Route ist ausgeblendet. Blende sie zur Bearbeitung wieder ein.'
            : result.status === 'readOnly'
              ? 'Diese Route ist schreibgeschützt.'
              : 'Wähle eine Route aus oder lege eine neue Route an.'
        } else if (edit.kind === 'move') {
          rejectionNotice = 'Aktiviere die Routenbearbeitung, um Routenpunkte zu ändern.'
        } else if (edit.kind === 'delete') {
          rejectionNotice = 'Aktiviere die Routenbearbeitung, um Routenpunkte zu löschen.'
        }
        return
      }

      const waypoint = `Routenpunkt auf „${result.routeName}“`
      let label: string
      switch (edit.kind) {
        case 'append':
          label = `${waypoint} hinzugefügt`
          successNotice = result.firstWaypoint
            ? 'Startpunkt gesetzt.'
            : edit.mode === 'straight'
              ? 'Routenpunkt mit gerader Verbindung gesetzt.'
              : 'Routenpunkt gesetzt; die Wegberechnung läuft.'
          break
        case 'insert':
          label = `${waypoint} eingefügt`
          successNotice = 'Neuer Routenpunkt gesetzt; die Abschnitte werden aktualisiert.'
          break
        case 'move':
          label = `${waypoint} verschoben`
          successNotice = 'Routenpunkt verschoben; die angrenzenden Segmente werden aktualisiert.'
          break
        case 'delete':
          label = `${waypoint} gelöscht`
          successNotice = 'Routenpunkt gelöscht; die Route wird aktualisiert.'
          break
        case 'segmentMode':
          label = `Verbindung auf „${result.routeName}“ geändert`
          break
      }
      return { project: result.project, label }
    })
    const message = accepted ? successNotice : rejectionNotice
    if (message) setNotice(message)
    if (accepted && edit.kind === 'delete') {
      setSelectedNode((current) =>
        current && current.routeId === routeId && current.nodeId === edit.nodeId ? null : current,
      )
    }
    return accepted
  }, [applyProjectEdit, setNotice, toolMode])

  const waypointMode = toolMode === 'straight' ? 'straight' : 'routed'
  const appendNode = useCallback((routeId: string | undefined, coordinate: Coordinate) =>
    commitWaypointEdit(routeId, { kind: 'append', nodeId: uid('node'), coordinate, mode: waypointMode }),
  [commitWaypointEdit, waypointMode])
  const updateNode = useCallback((routeId: string, nodeId: string, coordinate: Coordinate) =>
    commitWaypointEdit(routeId, { kind: 'move', nodeId, coordinate }), [commitWaypointEdit])
  const insertNodeAtCoordinate = useCallback((routeId: string, coordinate: Coordinate, neighbors: [string, string]) => {
    commitWaypointEdit(routeId, { kind: 'insert', nodeId: uid('node'), coordinate, neighbors, mode: waypointMode })
  }, [commitWaypointEdit, waypointMode])
  const removeNode = useCallback((routeId: string, nodeId: string) => {
    commitWaypointEdit(routeId, { kind: 'delete', nodeId })
  }, [commitWaypointEdit])

  const clearSearchLayerRef = useRef<() => void>(() => {})
  const placeSearch = usePlaceSearch(() => clearSearchLayerRef.current())
  const {
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    searchResults,
    searchLoading,
    searchMessage,
    setSearchMessage,
    searchInput,
    closeSearch,
    searchPlaces,
  } = placeSearch
  const selectPoiFromMap = useCallback((pointId: string) => {
    setSelectedPoi({ pointId, source: 'map' })
  }, [])
  const { mapContainer, exportSourceView, focusRouteOnMap, focusPointOnMap, focusSearchResultOnMap, clearSearchLayer, getMapView, mapZoom, osmPlaces } = useLeafletMap({
    project, editProject, setDragging, activeRoute, layerId, mapLayerRetry, toolMode, routePropertiesOpen, projectGeneration,
    start: initial.settings.start, units: settings.units, placesDiagnostics: settings.developer.placesDiagnostics,
    mapHoveredPoint: split?.marker ?? hoveredProfilePoint, sectionCoordinates: profile.section?.coordinates,
    selectedNode, selectedPoiId: selectedPoi?.pointId ?? null, selectPoiFromMap, contextMenu, setSelectedNode, setContextMenu,
    setErrorBanner, setNotice, setCacheWarning, setSearchMessage, openPointEditor, appendNode, updateNode, insertNodeAtCoordinate,
  })
  useEffect(() => {
    clearSearchLayerRef.current = clearSearchLayer
  }, [clearSearchLayer])

  function selectPoiFromList(point: MapPoint) {
    if (selectedPoi?.pointId === point.id) {
      setSelectedPoi(null)
    } else {
      setSelectedPoi({ pointId: point.id, source: 'list' })
      focusPointOnMap(point.coordinate)
    }
  }

  function selectRoute(route: Route) {
    setProject((current) => ({ ...current, activeRouteId: route.id }))
    if (route.id !== project.activeRouteId) {
      setSelectedNode(null)
      setSelectedPoi(null)
      setContextMenu(null)
    }
  }

  function cycleVisibility(route: Route) {
    setProject((current) => ({
      ...current,
      activeRouteId: current.activeRouteId || route.id,
      routes: current.routes.map((item) => item.id !== route.id ? item : {
        ...item,
        visibility: nextVisibility(item.visibility),
      }),
    }))
  }

  function deleteNode() {
    if (!contextMenu?.node) return
    removeNode(contextMenu.node.routeId, contextMenu.node.nodeId)
    setContextMenu(null)
  }

  function changeSegmentMode(mode: RouteSegmentMode) {
    if (!contextMenu?.node) return
    const { routeId, nodeId } = contextMenu.node
    commitWaypointEdit(routeId, { kind: 'segmentMode', nodeId, mode })
    setContextMenu(null)
  }

  function createRoute() {
    const route: Route = {
      id: uid('route'),
      name: `Neue ${project.routes.length + 1}. Route`,
      description: '',
      editable: true,
      nodes: [],
      ...settings.newRoutes,
    }
    if (!editProject(`Route „${route.name}“ angelegt`, (current) => ({
      ...current,
      routes: [...current.routes, route],
      activeRouteId: route.id,
    }))) return
    activateToolMode('route')
    setNotice('Neue Route aktiv. Klicke auf die Karte, um Routenpunkte zu setzen.')
  }

  function openRouteCreationDialog() {
    setRouteCreationMode('new')
    setRouteCreationDialogOpen(true)
  }

  function confirmRouteCreation() {
    setRouteCreationDialogOpen(false)
    if (routeCreationMode === 'new') {
      createRoute()
    } else {
      if (isTauri()) void importDesktopGpx()
      else importInput.current?.click()
    }
  }

  function copyRoute(route: Route) {
    const copiedName = routeCopyName(route.name, project.routes, routeCopyNumbers.current)
    const copiedProject = copyRouteInProject(project, route.id, uid, routeCopyNumbers.current)
    if (!editProject(`Route „${route.name}“ kopiert`, () => copiedProject)) return
    rememberRouteCopyName(copiedName, routeCopyNumbers.current)
    setSelectedNode(null)
    setSelectedPoi(null)
    setContextMenu(null)
    setNotice('Route kopiert.')
  }

  function deleteRoute({ id: routeId, name }: Route) {
    if (!editProject(`Route „${name}“ gelöscht`, (current) => {
      const remainingRoutes = current.routes.filter((route) => route.id !== routeId)
      return removePoiRouteAssignments({
        ...current,
        routes: remainingRoutes,
        activeRouteId: remainingActiveRoute(remainingRoutes, current.activeRouteId, ''),
      }, routeId)
    })) return
    setRouteEditor((current) => (current?.routeId === routeId ? null : current))
    setSelectedNode((current) => (current?.routeId === routeId ? null : current))
    setNotice('Route gelöscht.')
  }

  function beginProjectNameEdit() {
    setProjectNameDraft(project.name)
    setProjectDescriptionDraft(project.description)
    setEditingProjectName(true)
  }

  function saveProjectName() {
    if (!editProject('Projekteigenschaften geändert', (current) => ({
      ...current,
      name: projectNameDraft.trim() || current.name,
      description: projectDescriptionDraft.slice(0, 180),
    }))) return
    setEditingProjectName(false)
  }

  function cancelProjectNameEdit() {
    setEditingProjectName(false)
    setProjectNameDraft('')
    setProjectDescriptionDraft('')
  }

  const {
    exportRouteGpx,
    saveGpxFile,
    saveProject,
    confirmBeforeExit,
    isProjectDirty,
    newProject,
    openProject,
    importGpx,
    importDesktopGpx,
    importProject,
    getExportContext,
  } = useProjectFiles({
    project, replaceProject, editProject, setLayerId, setNotice, reportProblem,
    onProjectReplaced: (replacedProject) => {
      routeCopyNumbers.current = createRouteCopyNumbers(replacedProject.routes)
      setProjectGeneration((generation) => generation + 1)
      cancelProjectNameEdit()
      setRouteEditor(null)
      closePointEditor()
      setPoiIconPickerOpen(false)
      setOpenRouteMenu(null)
      setGpxExport(null)
      setSelectedNode(null)
      setHoveredProfilePoint(null)
      setContextMenu(null)
      dismissMapLinkFailure()
      setErrorBanner(null)
    },
  })

  function projectWithDraft() {
    const draft = projectDraftRef.current
    const projectToSave = draft.editingProjectName ? {
      ...project,
      name: draft.projectNameDraft.trim() || project.name,
      description: draft.projectDescriptionDraft.slice(0, 180),
    } : project
    return { projectToSave, isCurrent: () => {
      const current = projectDraftRef.current
      return current.editingProjectName === draft.editingProjectName &&
        current.projectNameDraft === draft.projectNameDraft &&
        current.projectDescriptionDraft === draft.projectDescriptionDraft
    } }
  }

  function askBeforeProjectChange(action: 'new' | 'open') {
    setProjectChangeDescription(action === 'new'
      ? 'Soll das aktuelle Projekt vor dem Erstellen eines neuen Projekts gespeichert werden?'
      : 'Soll das aktuelle Projekt vor dem Öffnen eines anderen Projekts gespeichert werden?')
    setProjectChangeDialogOpen(true)
    return new Promise<'save' | 'discard' | 'cancel'>((resolve) => {
      projectChangeChoiceRef.current = resolve
    })
  }

  function chooseProjectChange(choice: 'save' | 'discard' | 'cancel') {
    const resolve = projectChangeChoiceRef.current
    projectChangeChoiceRef.current = null
    setProjectChangeDialogOpen(false)
    resolve?.(choice)
  }

  useEffect(() => () => {
    projectChangeChoiceRef.current?.('cancel')
    projectChangeChoiceRef.current = null
  }, [])

  useEffect(() => {
    const projectToSave = editingProjectName ? {
      ...project,
      name: projectNameDraft.trim() || project.name,
      description: projectDescriptionDraft.slice(0, 180),
    } : project
    if (isTauri()) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isProjectDirty(projectToSave)) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [project, editingProjectName, projectNameDraft, projectDescriptionDraft, isProjectDirty])

  const { exitDialogOpen, chooseExit, exitApp } = useDesktopExit({
    getProjectToSave: projectWithDraft,
    confirmBeforeExit,
    reportProblem,
  })

  const dialogOpen = Boolean(split) || routePropertiesOpen || aboutOpen || cacheOpen || settingsOpen || routeCreationDialogOpen ||
    exitDialogOpen || projectChangeDialogOpen || Boolean(availableUpdate || osmPlaces.selectedPlace || imageExportRoute || gpxExport)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (dialogOpen || contextMenu || event.key !== 'Delete' || !selectedNode) return
      const target = event.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return
      }
      event.preventDefault()
      removeNode(selectedNode.routeId, selectedNode.nodeId)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [removeNode, dialogOpen, selectedNode, contextMenu])

  const saveShortcutRef = useRef(() => {})
  useLayoutEffect(() => {
    saveShortcutRef.current = () => {
      if (dialogOpen) return
      void saveProject(projectWithDraft().projectToSave)
    }
  })
  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
          event.key.toLowerCase() !== 's') return
      event.preventDefault()
      if (!event.repeat) saveShortcutRef.current()
    }
    window.addEventListener('keydown', handleSaveShortcut)
    return () => window.removeEventListener('keydown', handleSaveShortcut)
  }, [])

  async function createNewProject() {
    const { projectToSave, isCurrent } = projectWithDraft()
    await newProject(projectToSave, isCurrent, () => askBeforeProjectChange('new'))
  }

  function openMapSplit() {
    const full = profile.full
    if (!contextMenu || !canSplitRoute(activeRoute) || !full) return
    const distance = mapSplitDistance(activeRoute, contextMenu.coordinate, full.distances, contextMenu.node?.nodeId)
    const trigger = mapContainer.current
    setContextMenu(null)
    if (!(distance > 0 && distance < full.length)) {
      setNotice('Wähle einen Trennpunkt zwischen Start und Ziel. Beide Teile müssen eine positive Länge haben.')
      trigger?.focus()
      return
    }
    const coordinate = coordinateAtDistance(getDisplayedRouteCoordinates(activeRoute), full.distances, distance)
    setSplit({ route: activeRoute, distance, trigger, marker: { routeId: activeRoute.id, coordinate } })
  }

  function confirmSplit(options: SplitOptions) {
    if (!split) return
    setSplit(null)
    const accepted = applyProjectEdit((current) => {
      if (current.routes.find((route) => route.id === current.activeRouteId) !== split.route) {
        setNotice('Die Route hat sich geändert. Wähle den Trennpunkt erneut.')
        return
      }
      try {
        return {
          project: splitRoute(current, split.distance, options), label: 'Route trennen',
          onBudgetExceeded: () => reportProblem('Route nicht getrennt: Die Trennung überschreitet den Verlaufsspeicher (32 MiB) und wäre nicht rückgängig zu machen.'),
        }
      } catch (error) {
        if (!(error instanceof Error)) throw error
        reportProblem(`Route nicht getrennt: ${error.message}`)
      }
    })
    if (accepted) {
      setHoveredProfilePoint(null)
      setSelectedNode(null)
      setSelectedPoi(null)
      setNotice('Route getrennt. Teil 1 ist aktiv.')
    }
  }

  function navigateHistory(direction: HistoryDirection) {
    const label = navigate(direction)
    if (!label) return
    setOpenRouteMenu(null)
    setContextMenu(null)
    setNotice(`${direction === 'undo' ? 'Rückgängig' : 'Wiederholt'}: ${label}`)
  }

  function confirmDeleteRoute(route: Route) {
    const confirmed = window.confirm(`Soll die Route „${route.name}“ wirklich entfernt werden?`)
    setOpenRouteMenu(null)
    if (!confirmed) {
      setNotice('Entfernen der Route abgebrochen.')
      return
    }
    deleteRoute(route)
  }

  function showRouteProperties(route: Route) {
    selectRoute(route)
    focusRouteOnMap(route)
    if (searchOpen) closeSearch()
    setContextMenu(null)
    const bounds = routeCardRefs.current.get(route.id)?.getBoundingClientRect()
    if (bounds) {
      setRouteEditor({
        routeId: route.id,
        draft: { ...route },
        restoreFocus: routeCardRefs.current.get(route.id)?.querySelector<HTMLButtonElement>('.route-menu-trigger') ?? null,
        top: Math.max(8, Math.min(bounds.top, window.innerHeight - 380)),
        left: Math.max(8, Math.min(bounds.right + 8, window.innerWidth - 320)),
      })
    }
    setOpenRouteMenu(null)
  }

  function updateRouteDraft(patch: Partial<Route>) {
    setRouteEditor((current) =>
      current ? { ...current, draft: { ...current.draft, ...patch } } : current,
    )
  }

  function updatePointDraft(patch: Partial<MapPoint>) {
    setPointEditor((current) =>
      current && (current.draft.editable !== false || Object.keys(patch).every((key) => key === 'routeIds'))
        ? { ...current, draft: { ...current.draft, ...patch } }
        : current,
    )
  }

  function savePointProperties() {
    if (!pointEditor) return
    const point = pointEditor.draft.editable === false ? pointEditor.draft : {
      ...pointEditor.draft,
      name: pointEditor.draft.name.trim() || 'Neuer POI',
      description: pointEditor.draft.description.slice(0, 180),
      icon: pointEditor.draft.icon ? getPoiIcon(pointEditor.draft.icon).id : undefined,
    }
    const label = `POI „${point.name}“ ${pointEditor.isNew ? 'angelegt' : 'geändert'}`
    if (!editProject(label, (current) => ({
      ...current,
      points: pointEditor.isNew
        ? [...current.points, point]
        : current.points.map((item) => (item.id === point.id ? { ...point, visibility: item.visibility } : item)),
    }))) return
    closePointEditor()
    setNotice(pointEditor.isNew ? 'POI angelegt.' : 'POI aktualisiert.')
  }

  function deletePoint(pointId: string) {
    const point = project.points.find((item) => item.id === pointId)
    if (!point || point.editable === false) {
      if (point) setNotice('Schreibgeschützte GPX-POIs können nicht gelöscht werden.')
      return
    }
    if (!editProject(`POI „${point.name}“ gelöscht`, (current) => ({
      ...current,
      points: current.points.filter((point) => point.id !== pointId),
    }))) return
    closePointEditor()
    setNotice('POI gelöscht.')
  }

  function changePoiRouteAssignment(pointId: string, routeId: string, assigned: boolean) {
    const accepted = applyProjectEdit((current) => {
      const point = current.points.find((item) => item.id === pointId)
      if (!point) return
      const next = setPoiRouteAssignment(current, pointId, routeId, assigned)
      if (next === current) return
      return {
        project: next,
        label: `POI „${point.name || 'Unbenannt'}“ ${assigned ? 'Tour zugeordnet' : 'aus Tour entfernt'}`,
      }

    })
    if (accepted) setNotice(assigned ? 'POI der Tour zugeordnet.' : 'POI aus der Tour entfernt.')
  }

  function cyclePoiVisibility(pointId: string) {
    setProject((current) => ({
      ...current,
      points: current.points.map((point) => point.id === pointId
        ? { ...point, visibility: nextVisibility(point.visibility) } : point),
    }))
  }

  function confirmDeletePoint() {
    if (!pointEditor || pointEditor.isNew || pointEditor.draft.editable === false) return
    const pointName = pointEditor.draft.name.trim() || 'Neuer POI'
    if (window.confirm(`Soll der POI „${pointName}“ wirklich gelöscht werden?`)) {
      deletePoint(pointEditor.pointId)
    }
  }

  function saveRouteProperties() {
    if (!routeEditor) return
    if (
      routeEditor.draft.showDistanceMarkers &&
      routeEditor.draft.distanceMarkerMode === 'manual' &&
      !isValidDistanceMarkerStepKm(routeEditor.draft.distanceMarkerStepKm)
    ) {
      setNotice(
        `Die manuelle Schrittweite muss zwischen ${formatNumberInput(distanceInUnit(DISTANCE_MARKER_MIN_STEP_KM, settings.units.distance))} und ${formatNumberInput(distanceInUnit(DISTANCE_MARKER_MAX_STEP_KM, settings.units.distance))} ${settings.units.distance} liegen.`,
      )
      return
    }
    const { name, description, type, color, customColor, showDistanceMarkers, distanceMarkerMode, distanceMarkerStepKm } = routeEditor.draft
    if (!editProject(`Eigenschaften von „${name}“ geändert`, (current) => ({
      ...current,
      routes: current.routes.map((route) => {
        if (route.id !== routeEditor.routeId) return route
        const styled = { ...route, color, customColor, showDistanceMarkers, distanceMarkerMode, distanceMarkerStepKm }
        if (!route.editable) return styled
        const updated = { ...styled, name, description }
        return route.type === type ? updated : withRoutingInputs(updated, route.nodes, type)
      }),
    }))) return
    setRouteEditor(null)
  }

  function openRouteActions(routeId: string, button: HTMLButtonElement, focusLast = false) {
    const bounds = button.getBoundingClientRect()
    const sidebarRight = button.closest('.sidebar')?.getBoundingClientRect().right
    const preferredLeft = sidebarCollapsed && sidebarRight !== undefined
      ? sidebarRight + 8
      : bounds.right - 160
    setOpenRouteMenu({
      routeId,
      top: Math.max(8, Math.min(bounds.bottom + 5, window.innerHeight - 168)),
      left: Math.max(8, Math.min(preferredLeft, window.innerWidth - 168)),
      focusLast,
    })
  }

  function retryRouting(route: Route) {
    if (!route.editable || route.nodes.length < 2) return
    retryRouteRouting(route.id)
    setErrorBanner((current) =>
      current?.action === 'routing-retry' && current.routeId === route.id
        ? null
        : current,
    )
    setNotice(`${ROUTING_PROVIDER.label} wird erneut versucht.`)
  }

  function retryMapLayer(failedLayerId: string) {
    setMapLayerRetry((current) => ({ layerId: failedLayerId, sequence: (current?.sequence ?? 0) + 1 }))
  }

  function saveSettings(next: Settings): string | null {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
      if (settings.developer.cacheDiagnostics && !next.developer.cacheDiagnostics) {
        tileDiagnostics.clear()
      }
      setSettings(next)
      return null
    } catch (error) {
      console.error('Einstellungen konnten nicht gespeichert werden.', error)
      return 'Einstellungen konnten nicht gespeichert werden.'
    }
  }

  return (
    <>
      <input
        ref={importInput}
        className="hidden-input"
        type="file"
        accept=".gpx,application/gpx+xml"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) importGpx(file)
        }}
      />
      <div
        className="app-shell"
        inert={dialogOpen}
        onClick={() => contextMenu && setContextMenu(null)}
      >

      <ProjectHeader projectInput={projectInput} newProject={() => { void createNewProject() }}
        openProject={() => {
          const { projectToSave, isCurrent } = projectWithDraft()
          void openProject(
            () => projectInput.current?.click(),
            projectToSave,
            isCurrent,
            () => askBeforeProjectChange('open'),
          )
        }}
        saveProject={() => { void saveProject(projectWithDraft().projectToSave) }}
        saveProjectAs={() => { void saveProject(projectWithDraft().projectToSave, true) }} importProject={importProject}
        exportGpx={project.routes.length ? () => setGpxExport({}) : undefined}
        openCache={() => setCacheOpen(true)} openAbout={() => setAboutOpen(true)} openSettings={() => setSettingsOpen(true)}
        desktop={isTauri()} exitApp={() => { void exitApp() }}>
        <HistoryControls undoLabel={undoLabel} redoLabel={redoLabel}
          blocked={dialogOpen || editingProjectName || dragging}
          onNavigate={navigateHistory} />
      </ProjectHeader>

      <main className={`workspace${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
        <aside className="sidebar" id="route-sidebar">
          <div className={`sidebar-heading ${editingProjectName ? 'editing' : ''}`}>
            <div className="sidebar-heading-bar">
              <span className="eyebrow">Projekt</span>
              <button
                className="icon-button panel-toggle sidebar-collapse-toggle"
                type="button"
                title={sidebarCollapsed ? 'Seitenleiste vergrößern' : 'Seitenleiste verkleinern'}
                aria-label={sidebarCollapsed ? 'Seitenleiste vergrößern' : 'Seitenleiste verkleinern'}
                aria-expanded={!sidebarCollapsed}
                aria-controls="route-sidebar"
                disabled={editingProjectName}
                onClick={() => {
                  setOpenRouteMenu(null)
                  setSidebarCollapsed((collapsed) => !collapsed)
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="1.5" y="2.5" width="13" height="11" rx="1.4" />
                  <path d="M5.5 2.5v11" />
                  <path d={sidebarCollapsed ? 'm8.6 6 2 2-2 2' : 'm10.6 6-2 2 2 2'} />
                </svg>
              </button>
            </div>
            <div>
              <div className="project-title-row">
                {editingProjectName ? (
                  <input
                    className="project-name"
                    value={projectNameDraft}
                    onChange={(event) => setProjectNameDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        saveProjectName()
                      } else if (event.key === 'Escape') {
                        cancelProjectNameEdit()
                      }
                    }}
                    aria-label="Projektname"
                  />
                ) : (
                  <div className="project-name-display" aria-label="Projektname" title={project.name}>
                    {project.name}
                  </div>
                )}
                {!editingProjectName && (
                  <button
                    className="project-name-edit"
                    type="button"
                    aria-label="Projektnamen bearbeiten"
                    title="Projektnamen bearbeiten"
                    onClick={beginProjectNameEdit}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M11.8 2.2a1.4 1.4 0 0 1 2 2L6 12l-3 .8.8-3 8-7.6Z" />
                      <path d="m10.7 3.3 2 2" />
                    </svg>
                  </button>
                )}
              </div>
              <textarea
                ref={projectDescriptionInput}
                className="project-description"
                value={editingProjectName ? projectDescriptionDraft : project.description}
                onChange={(event) => setProjectDescriptionDraft(event.target.value.slice(0, 180))}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && editingProjectName) cancelProjectNameEdit()
                }}
                disabled={!editingProjectName}
                placeholder="Projektbeschreibung"
                aria-label="Projektbeschreibung"
                maxLength={180}
                rows={2}
              />
              {editingProjectName && (
                <span className="description-length">
                  {projectDescriptionDraft.length}/180 Zeichen
                </span>
              )}
              {editingProjectName && (
                <div className="project-edit-actions">
                  <button
                    className="project-edit-action cancel"
                    type="button"
                    aria-label="Projektänderungen verwerfen"
                    title="Abbrechen"
                    onClick={cancelProjectNameEdit}
                  >
                    Abbrechen
                  </button>
                  <button
                    className="project-edit-action save"
                    type="button"
                    aria-label="Projektänderungen übernehmen"
                    title="Übernehmen"
                    onClick={saveProjectName}
                  >
                    Übernehmen
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="sidebar-view-tabs" role="group" aria-label="Projektinhalte">
            <button type="button" aria-label={`Routen ${project.routes.length}`} aria-pressed={sidebarView === 'routes'} onClick={() => setSidebarView('routes')}>
              Routen <span>{project.routes.length}</span>
            </button>
            <button type="button" aria-label={`POIs ${project.points.length}`} aria-pressed={sidebarView === 'pois'} onClick={() => setSidebarView('pois')}>
              POIs <span>{project.points.length}</span>
            </button>
          </div>
          {sidebarView === 'routes'
            ? <RouteList key={sidebarCollapsed ? 'compact' : 'expanded'} project={project}
              units={settings.units} compact={sidebarCollapsed}
              onCreateRoute={openRouteCreationDialog}
              onCopyRoute={copyRoute}
              onMoveRoute={(id, index) => editProject('Touren neu angeordnet', (current) => moveRoute(current, id, index))}
              openRouteMenu={openRouteMenu} setOpenRouteMenu={setOpenRouteMenu}
              routeMenuRef={routeMenuRef} routeMenuPopoverRef={routeMenuPopoverRef}
              routeMenuButtonRef={routeMenuButtonRef} routeCardRefs={routeCardRefs}
              selectRoute={selectRoute} focusRoute={focusRouteOnMap} cycleVisibility={cycleVisibility}
              openRouteActions={openRouteActions}
              showRouteProperties={showRouteProperties} exportRoute={async (route) => {
                if (lacksOriginalGpxTrack(route)) setGpxExport({ routeId: route.id, restoreFocus: routeMenuButtonRef.current })
                else await exportRouteGpx(route.id)
              }}
              selectedPoi={selectedPoi} onSelectPoi={selectPoiFromList}
              openImageExport={setImageExportRoute} confirmDeleteRoute={confirmDeleteRoute} />
            : <PoiList project={project} compact={sidebarCollapsed} selectedPoi={selectedPoi}
              onSelectPoi={selectPoiFromList}
              onRouteAssignment={changePoiRouteAssignment} onCycleVisibility={cyclePoiVisibility} />}
          {routeEditor &&
            createPortal(
              <>
                <div className="route-editor-backdrop" aria-hidden="true" />
                <RouteEditor route={routeEditor.draft} units={settings.units} top={routeEditor.top} left={routeEditor.left}
                  updateRouteDraft={updateRouteDraft}
                  saveRouteProperties={saveRouteProperties} close={() => setRouteEditor(null)}
                  restoreFocus={routeEditor.restoreFocus} />
              </>,
              document.body,
            )}
          {pointEditor &&
            createPortal(
              <>
                <div className="route-editor-backdrop" aria-hidden="true" />
                <PointEditor key={pointEditor.pointId} point={pointEditor.draft} routes={project.routes} isNew={pointEditor.isNew}
                  assignmentChanged={JSON.stringify(pointEditor.draft.routeIds) !== JSON.stringify(project.points.find((point) => point.id === pointEditor.pointId)?.routeIds)}
                  top={pointEditor.top} left={pointEditor.left} poiIconPickerOpen={poiIconPickerOpen}
                  setPoiIconPickerOpen={setPoiIconPickerOpen} updatePointDraft={updatePointDraft}
                  confirmDeletePoint={confirmDeletePoint} savePointProperties={savePointProperties}
                  close={closePointEditor} />
              </>,
              document.body,
            )}
          {routeCreationDialogOpen &&
            createPortal(
              <>
                <div className="route-editor-backdrop" aria-hidden="true" />
                <RouteCreationDialog mode={routeCreationMode}
                  onModeChange={setRouteCreationMode} onClose={() => setRouteCreationDialogOpen(false)}
                  onConfirm={confirmRouteCreation} />
              </>,
              document.body,
            )}

        </aside>

        <section className="content-column">
          <section className="map-panel">
            <div className={`map-canvas map-mode-${toolMode}`}>
              <div ref={mapContainer} className="map-container" />
            </div>
            <MapToolbar searchOpen={searchOpen} routePropertiesOpen={routePropertiesOpen}
              closeSearch={closeSearch} setSearchOpen={setSearchOpen} searchPlaces={searchPlaces}
              searchInput={searchInput} searchQuery={searchQuery} setSearchQuery={setSearchQuery}
              searchLoading={searchLoading} searchMessage={searchMessage} searchResults={searchResults}
              focusSearchResultOnMap={focusSearchResultOnMap} setSearchMessage={setSearchMessage}
              toolMode={toolMode} activateToolMode={activateToolMode}
              layerId={layerId} overlayIds={project.mapOverlayIds ?? []} osmPlaces={osmPlaces}
              onCreatePoiFromOsm={createPoiFromOsm}
              changeLayer={(nextLayerId) => {
                setLayerId(nextLayerId)
                setProject((current) => ({ ...current, mapLayerId: nextLayerId }))
              }}
              toggleOverlay={(id, enabled) => setProject((current) => ({
                ...current,
                mapOverlayIds: enabled
                  ? [...(current.mapOverlayIds ?? []).filter((item) => item !== id), id]
                  : (current.mapOverlayIds ?? []).filter((item) => item !== id),
              }))} />
            {(notice || mapLinkFailure || problems.length > 0 || ((toolMode === 'route' || toolMode === 'straight') && activeRoute?.visibility === 'hidden')) && (
              <div className="map-notice-stack">
                {mapLinkFailure && (
                  <div className="map-notice map-problem" role="alert">
                    <label>
                      {mapLinkFailure.message} Kopiere den Link in die Adresszeile:
                      <input className="map-link" readOnly value={mapLinkFailure.url} onFocus={(event) => event.target.select()} />
                    </label>
                    <button type="button" onClick={dismissMapLinkFailure} aria-label="Meldung schließen">×</button>
                  </div>
                )}
                {(toolMode === 'route' || toolMode === 'straight') && activeRoute?.visibility === 'hidden' && (
                  <div className="map-notice" role="status">
                    Die aktive Route ist ausgeblendet. Blende sie zur Bearbeitung wieder ein.
                  </div>
                )}
                {problems.map((problem) => (
                  <div className="map-notice map-problem" role="alert" key={problem}>
                    <span>{problem}</span>
                    <button type="button" onClick={() => dismissProblem(problem)} aria-label="Meldung schließen">×</button>
                  </div>
                ))}
                {notice && <div className="map-notice" role="status">{notice}</div>}
              </div>
            )}
            {cacheWarning && (
              <div className="map-notice map-cache-warning" role="status">
                {cacheWarning}
                <button type="button" onClick={() => setCacheWarning('')} aria-label="Cachewarnung schließen">×</button>
              </div>
            )}
            {visibleErrorBanner && (
              <StatusBanner
                title={visibleErrorBanner.title}
                message={visibleErrorBanner.message}
                actionLabel={
                  visibleErrorBanner.action === 'map-retry'
                    ? 'Kartenlayer erneut laden'
                    : 'Routing erneut versuchen'
                }
                onAction={() => {
                  if (visibleErrorBanner.action === 'map-retry') {
                    retryMapLayer(visibleErrorBanner.layerId ?? layerId)
                    return
                  }
                  const route = visibleErrorBanner.routeId
                    ? project.routes.find((item) => item.id === visibleErrorBanner.routeId)
                    : undefined
                  if (route) retryRouting(route)
                }}
                onClose={() => setErrorBanner(null)}
              />
            )}
            {contextMenu && (
              <MapContextMenu
                menu={contextMenu}
                onSplit={canSplitRoute(activeRoute) && (contextMenu.onRouteLine || contextMenu.node?.routeId === activeRoute.id)
                  ? openMapSplit : undefined}
                route={contextMenu.node ? activeRoute : undefined}
                toolMode={toolMode}
                onModeChange={changeSegmentMode}
                onRetry={() => {
                  if (!contextMenu.node) return
                  retryRouteRouting(contextMenu.node.routeId, contextMenu.node.nodeId)
                  setContextMenu(null)
                  setNotice(`${ROUTING_PROVIDER.label} wird erneut versucht.`)
                }}
                onDelete={deleteNode}
                onClose={() => setContextMenu(null)}
                onOpenMap={(provider) => void openOnlineMap(provider, contextMenu.coordinate, contextMenu.zoom)}
              />
            )}
          </section>

          <ElevationProfile key={activeRoute?.id} activeRoute={activeRoute} profilePointDetails={profilePointDetails}
            setDragging={setDragging}
            profile={profile}
            setHoveredProfilePoint={setHoveredProfilePoint}
            clearProfileSelection={() => { setHoveredProfilePoint(null); setSelectedNode(null) }}
            elevationExpanded={elevationExpanded}
            setElevationExpanded={setElevationExpanded} units={settings.units} />
        </section>
      </main>
      {split && createPortal(<RouteSplitDialog name={split.route.name} restoreFocus={split.trigger}
        position={`${rangeDistance(split.distance, settings.units.distance, split.distance)} ${settings.units.distance}`}
        onClose={() => setSplit(null)} onConfirm={confirmSplit} />, document.body)}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {settingsOpen && <SettingsDialog settings={settings} getMapView={getMapView} onSave={saveSettings} onClose={() => setSettingsOpen(false)}
        desktop={isTauri()} onLoggingError={reportProblem} />}
      {availableUpdate && <UpdateDialog
        currentVersion={availableUpdate.currentVersion}
        availableVersion={availableUpdate.availableVersion}
        onClose={() => setAvailableUpdate(null)}
      />}
      {cacheOpen && <CacheDialog onClose={() => setCacheOpen(false)}
        layerIds={[layerId, ...(project.mapOverlayIds ?? [])]} retry={retryMapLayer}
        project={project} mapZoom={mapZoom}
        diagnosticsEnabled={settings.developer.cacheDiagnostics} reportProblem={reportProblem} />}
      {gpxExport && createPortal(<GpxExportDialog project={project} routeId={gpxExport.routeId}
        restoreFocus={gpxExport.restoreFocus} saveFile={saveGpxFile} onNotice={setNotice}
        onProblem={reportProblem} onClose={() => setGpxExport(null)} />, document.body)}
      {imageExportRoute && <ImageExportDialog
        project={project}
        route={imageExportRoute}
        sourceView={exportSourceView}
        layerId={layerId}
        places={osmPlaces.visiblePlaces}
        units={settings.units}
        getExportContext={() => getExportContext('image')}
        onClose={() => setImageExportRoute(null)}
      />}
      </div>
      {exitDialogOpen && <ExitDialog onChoose={chooseExit} />}
      {projectChangeDialogOpen && <ExitDialog
        onChoose={chooseProjectChange}
        description={projectChangeDescription}
        discardLabel="Nicht speichern"
      />}
    </>
  )
}

export default App
