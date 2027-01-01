import { createPortal } from 'react-dom'
import { useMemo, useState } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { formatRouteMetrics, routeMetrics } from '../../domain/routeMetrics'
import { getRoutePositionKm, type MapPoint } from '../../domain/routeModel'
import type { PoiSelection } from '../../app/appTypes'
import type { Units } from '../../domain/settings'
import { DEFAULT_ROUTE_COLOR, getDisplayedRouteCoordinates, type ProjectFile, type Route } from '../../domain/routeModel'
import { getPoiIcon, getPoiIconCategory, poiIconSvg } from '../../integrations/map/poiIcons'
import { VisibilityButton } from '../shared/VisibilityButton'
import { RouteMoveHandle } from './RouteMoveHandle'

type RouteMenu = { routeId: string; top: number; left: number }
type PoiSortBy = 'name' | 'category' | 'route'
type PoiSort = { by: PoiSortBy; ascending: boolean }
const defaultPoiSort: PoiSort = { by: 'route', ascending: true }
const poiNameCollator = new Intl.Collator('de', { sensitivity: 'base', numeric: true })

function sortRoutePois(points: MapPoint[], route: Route, sort: PoiSort) {
  const indexed = points.map((point, index) => ({
    point,
    index,
    routePosition: getRoutePositionKm(route, point.coordinate),
    category: getPoiIconCategory(point.icon)?.label,
  }))
  const hasRoutePosition = indexed.some((entry) => entry.routePosition !== null)
  const routePositionFor = (entry: typeof indexed[number]) =>
    hasRoutePosition ? entry.routePosition : entry.index

  return indexed.sort((a, b) => {
    let comparison = 0
    if (sort.by === 'name') {
      comparison = poiNameCollator.compare(a.point.name, b.point.name)
    } else if (sort.by === 'category') {
      if (a.category === undefined || b.category === undefined) {
        if (a.category !== b.category) return a.category === undefined ? 1 : -1
      } else {
        comparison = poiNameCollator.compare(a.category, b.category)
      }
    } else {
      const aPosition = routePositionFor(a)
      const bPosition = routePositionFor(b)
      comparison = aPosition === null || bPosition === null
        ? aPosition === bPosition ? 0 : aPosition === null ? 1 : -1
        : aPosition - bPosition
    }
    return comparison === 0 ? a.index - b.index : comparison * (sort.ascending ? 1 : -1)
  }).map(({ point }) => point)
}

export function RouteList({ project, openRouteMenu, setOpenRouteMenu, routeMenuRef, routeMenuPopoverRef,
  routeMenuButtonRef, routeCardRefs, selectRoute, focusRoute, cycleVisibility, openRouteActions, showRouteProperties, exportRoute, compact,
  selectedPoi, onSelectPoi, onMoveRoute,
  openImageExport, confirmDeleteRoute, onCopyRoute, onCreateRoute, units }: {
  units: Units
  compact: boolean
  onCreateRoute: () => void
  onCopyRoute: (route: Route) => void
  onMoveRoute: (id: string, index: number) => void
  project: ProjectFile
  selectedPoi: PoiSelection | null
  onSelectPoi: (point: MapPoint) => void
  openRouteMenu: RouteMenu | null
  setOpenRouteMenu: Dispatch<SetStateAction<RouteMenu | null>>
  routeMenuRef: RefObject<HTMLDivElement | null>
  routeMenuPopoverRef: RefObject<HTMLDivElement | null>
  routeMenuButtonRef: RefObject<HTMLButtonElement | null>
  routeCardRefs: RefObject<Map<string, HTMLDivElement>>
  selectRoute: (route: Route) => void
  focusRoute: (route: Route) => void
  cycleVisibility: (route: Route) => void
  openRouteActions: (id: string, button: HTMLButtonElement, focusLast?: boolean) => void
  showRouteProperties: (route: Route) => void
  exportRoute: (route: Route) => Promise<void>
  openImageExport: (route: Route) => void
  confirmDeleteRoute: (route: Route) => void
}) {
  const openMenuRoute = openRouteMenu
    ? project.routes.find((route) => route.id === openRouteMenu.routeId)
    : undefined
  const [tooltip, setTooltip] = useState<{ routeId: string; top: number; left: number } | null>(null)
  const tooltipRoute = compact && tooltip
    ? project.routes.find((route) => route.id === tooltip.routeId)
    : undefined
  const tooltipMetrics = tooltipRoute
    ? formatRouteMetrics(routeMetrics(tooltipRoute), units)
    : undefined
  const [poiSorts, setPoiSorts] = useState<Record<string, PoiSort>>({})
  const routePois = useMemo(() => new Map(project.routes.map((route) => {
    const sort = poiSorts[route.id] ?? defaultPoiSort
    const points = project.points.filter((point) => point.routeIds.includes(route.id))
    return [route.id, sortRoutePois(points, route, sort)] as const
  })), [poiSorts, project.points, project.routes])

  function choosePoiSort(routeId: string, by: PoiSortBy) {
    setPoiSorts((current) => {
      const sort = current[routeId] ?? defaultPoiSort
      return {
        ...current,
        [routeId]: sort.by === by
          ? { by, ascending: !sort.ascending }
          : { by, ascending: true },
      }
    })
  }

  function togglePoiSortDirection(routeId: string) {
    setPoiSorts((current) => {
      const sort = current[routeId] ?? defaultPoiSort
      return { ...current, [routeId]: { ...sort, ascending: !sort.ascending } }
    })
  }

  function showTooltip(routeId: string, trigger: HTMLButtonElement) {
    if (!compact) return
    const bounds = trigger.getBoundingClientRect()
    const sidebarRight = trigger.closest('.sidebar')?.getBoundingClientRect().right ?? bounds.right
    const tooltipWidth = 260
    setTooltip({
      routeId,
      top: Math.max(8, Math.min(bounds.top, window.innerHeight - 220)),
      left: Math.min(sidebarRight + 8, Math.max(8, window.innerWidth - tooltipWidth - 8)),
    })
  }

  return (
    <>
      <section className="route-list-section" aria-labelledby="route-list-heading">
          <div className="route-list-heading">
            <h2 className="route-list-heading-title" id="route-list-heading">Routen</h2>
            <button
              className="icon-button route-list-add"
              type="button"
              title="Neue Route erstellen oder GPX importieren"
              aria-label="Neue Route erstellen oder GPX importieren"
              onClick={onCreateRoute}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 3.5v9M3.5 8h9" />
              </svg>
            </button>
          </div>
          <div className="route-list" onScroll={() => setTooltip(null)}>
            {project.routes.map((route, index) => {
              const metrics = routeMetrics(route)
              const display = formatRouteMetrics(metrics, units)
              const active = route.id === project.activeRouteId
              const routeType = route.gpxType ?? (route.type === 'hiking' ? 'Wandern' : 'Radfahren')
              const points = routePois.get(route.id) ?? []
              const poiSort = poiSorts[route.id] ?? defaultPoiSort
              return (
                <div className={`route-entry ${active ? 'selected' : ''}`} key={route.id}>
                  <div
                    className={`route-card ${active ? 'selected' : ''}`}
                    ref={(element) => {
                      if (element) routeCardRefs.current.set(route.id, element)
                      else routeCardRefs.current.delete(route.id)
                    }}
                  >
                    {!compact && project.routes.length > 1 && (
                      <RouteMoveHandle name={route.name} index={index} count={project.routes.length}
                        onMove={(destination) => onMoveRoute(route.id, destination)} />
                    )}
                    <button
                      className="route-card-main"
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      aria-label={`${route.name}${active ? ', aktive Route' : ''}. ${routeType}, ${display.distance} ${units.distance}, ${display.duration}, Aufstieg ${display.ascent} ${units.elevation}, Abstieg ${display.descent} ${units.elevation}${route.editable ? '' : ', schreibgeschützt'}`}
                      aria-describedby={tooltip?.routeId === route.id ? `route-details-${route.id}` : undefined}
                      onClick={() => selectRoute(route)}
                      onPointerEnter={(event) => showTooltip(route.id, event.currentTarget)}
                      onPointerLeave={() => setTooltip(null)}
                      onFocus={(event) => showTooltip(route.id, event.currentTarget)}
                      onBlur={() => setTooltip(null)}
                    >
                      <span
                        className={`route-color ${route.type}`}
                        style={{ backgroundColor: route.color ?? DEFAULT_ROUTE_COLOR }}
                      />
                      <span className="route-card-content">
                        <span className="route-card-title">
                            {route.name}
                            {!route.editable && (
                              <span className="lock-badge" title="Diese Route ist schreibgeschützt">
                                Schreibgeschützt
                              </span>
                            )}
                          </span>
                          {route.description && (
                            <span className="route-card-description">{route.description}</span>
                          )}
                          {(route.editable || route.gpxType) && (
                            <span className="route-card-meta">
                              {route.gpxType ??
                                (route.type === 'hiking' ? 'Wandern' : 'Radfahren')}
                            </span>
                          )}
                        <span className="route-card-stats">
                          <span>{display.distance} {units.distance}</span>
                          <span>{display.duration}</span>
                          <span>↗ {display.ascent} {units.elevation}</span>
                          <span>↘ {display.descent} {units.elevation}</span>
                        </span>
                      </span>
                    </button>
                    <span className="route-card-actions">
                      <VisibilityButton kind="route" name={route.name} visibility={route.visibility} onClick={() => cycleVisibility(route)} />
                      <button
                        className="route-action-button"
                        type="button"
                        aria-label={`${route.name} zentrieren und vollständig einpassen`}
                        title="Route zentrieren und vollständig einpassen"
                        disabled={getDisplayedRouteCoordinates(route).length === 0}
                        onClick={() => focusRoute(route)}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />
                        </svg>
                      </button>
                      <div
                        className="route-menu"
                        ref={openRouteMenu?.routeId === route.id ? routeMenuRef : null}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault()
                            setOpenRouteMenu(null)
                            routeMenuButtonRef.current?.focus()
                          }
                        }}
                      >
                        <button
                          ref={openRouteMenu?.routeId === route.id ? routeMenuButtonRef : null}
                          className="route-menu-trigger"
                          type="button"
                          aria-haspopup="menu"
                          aria-expanded={openRouteMenu?.routeId === route.id}
                          aria-controls={`route-menu-${route.id}`}
                          aria-label={`Aktionen für ${route.name}`}
                          title="Routenaktionen"
                          onClick={(event) => {
                            setTooltip(null)
                            if (openRouteMenu?.routeId === route.id) {
                              setOpenRouteMenu(null)
                            } else {
                              openRouteActions(route.id, event.currentTarget)
                            }
                          }}
                          onKeyDown={(event) => {
                            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
                            event.preventDefault()
                            openRouteActions(
                              route.id,
                              event.currentTarget,
                              event.key === 'ArrowUp' || event.key === 'End',
                            )
                          }}
                        >
                          ⋮
                        </button>
                      </div>
                    </span>
                  </div>
                  <details className="route-pois">
                    <summary aria-label={`POIs für ${route.name}, ${points.length} ${points.length === 1 ? 'POI' : 'POIs'}`}>
                      <span>POIs</span>
                      <span className="route-poi-count">{points.length}</span>
                    </summary>
                    <div className="route-poi-sort" role="group" aria-label={`POIs für ${route.name} sortieren`}>
                      <button
                        type="button"
                        className="route-poi-sort-button"
                        aria-label={`Nach Name sortieren${poiSort.by === 'name' ? `, ${poiSort.ascending ? 'aufsteigend' : 'absteigend'}` : ''}`}
                        title="Nach Name sortieren"
                        aria-pressed={poiSort.by === 'name'}
                        onClick={() => choosePoiSort(route.id, 'name')}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 16 7 5l4 11M4.5 12h5M13 6h5M13 10h4M13 14h3" /></svg>
                      </button>
                      <button
                        type="button"
                        className="route-poi-sort-button"
                        aria-label={`Nach Symbolkategorie sortieren${poiSort.by === 'category' ? `, ${poiSort.ascending ? 'aufsteigend' : 'absteigend'}` : ''}`}
                        title="Nach Symbolkategorie sortieren"
                        aria-pressed={poiSort.by === 'category'}
                        onClick={() => choosePoiSort(route.id, 'category')}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="5" r="2" /><circle cx="5" cy="15" r="2" /><path d="M10 5h7M10 10h7M10 15h7" /></svg>
                      </button>
                      <button
                        type="button"
                        className="route-poi-sort-button"
                        aria-label={`Entlang der Route sortieren${poiSort.by === 'route' ? `, ${poiSort.ascending ? 'aufsteigend' : 'absteigend'}` : ''}`}
                        title="Entlang der Route sortieren"
                        aria-pressed={poiSort.by === 'route'}
                        onClick={() => choosePoiSort(route.id, 'route')}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15h4l3-8 3 6h4" /><circle cx="3" cy="15" r="1" /><circle cx="17" cy="13" r="1" /></svg>
                      </button>
                      <button
                        type="button"
                        className="route-poi-sort-button"
                        aria-label={`Sortierreihenfolge ${poiSort.ascending ? 'aufsteigend' : 'absteigend'}`}
                        title="Sortierreihenfolge umkehren"
                        onClick={() => togglePoiSortDirection(route.id)}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <path d={poiSort.ascending ? 'M6 16V4m-3 3 3-3 3 3M14 4v12m-3-3 3 3 3-3' : 'M6 4v12m-3-3 3 3 3-3M14 16V4m-3 3 3-3 3 3'} />
                        </svg>
                      </button>
                    </div>
                    <div className="route-poi-content">
                      {points.length === 0
                        ? <p className="route-poi-empty">Noch keine POIs dieser Tour zugeordnet.</p>
                        : <ul className="route-poi-items">
                          {points.map((point) => {
                            const category = getPoiIconCategory(point.icon)?.label ?? 'Ohne Symbolkategorie'
                            const selected = selectedPoi?.pointId === point.id
                            return (
                              <li key={point.id}>
                                <button
                                  className={`route-poi-item${selected ? ' selected' : ''}`}
                                  type="button"
                                  aria-label={`${point.name || 'Unbenannter POI'}, ${category}`}
                                  aria-pressed={selected}
                                  title={`${point.name || 'Unbenannter POI'} · ${category}`}
                                  onClick={() => onSelectPoi(point)}
                                >
                                  <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: poiIconSvg(getPoiIcon(point.icon), 'route-poi-icon') }} />
                                  <span>{point.name || 'Unbenannter POI'}</span>
                                </button>
                              </li>
                            )
                          })}
                        </ul>}
                    </div>
                  </details>
                </div>
              )
            })}
          </div>
      </section>

          {openMenuRoute &&
            openRouteMenu &&
            createPortal(
              <div
                ref={routeMenuPopoverRef}
                className="route-menu-popover"
                role="menu"
                id={`route-menu-${openMenuRoute.id}`}
                aria-label={`Aktionen für ${openMenuRoute.name}`}
                style={{ top: openRouteMenu.top, left: openRouteMenu.left }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    event.stopPropagation()
                    setOpenRouteMenu(null)
                    routeMenuButtonRef.current?.focus()
                  } else if (event.key === 'Tab') {
                    setOpenRouteMenu(null)
                    routeMenuButtonRef.current?.focus()
                  } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                    event.preventDefault()
                    const items = Array.from(
                      routeMenuPopoverRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [],
                    )
                    const index = items.indexOf(document.activeElement as HTMLButtonElement)
                    const next = event.key === 'Home' ? 0
                      : event.key === 'End' ? items.length - 1
                        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
                    items[next]?.focus()
                  }
                }}
              >
                <button
                  className="route-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => showRouteProperties(openMenuRoute)}
                >
                  Eigenschaften
                </button>
                <button
                  className="route-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenRouteMenu(null)
                    openImageExport(openMenuRoute)
                  }}
                >
                  Als Bild exportieren…
                </button>
                <button
                  className="route-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenRouteMenu(null)
                    routeMenuButtonRef.current?.focus()
                    void exportRoute(openMenuRoute)
                  }}
                >
                  GPX exportieren
                </button>
                <button
                  className="route-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenRouteMenu(null)
                    routeMenuButtonRef.current?.focus()
                    onCopyRoute(openMenuRoute)
                  }}
                >
                  Route kopieren
                </button>
                <button
                  className="route-menu-item danger"
                  type="button"
                  role="menuitem"
                  onClick={() => confirmDeleteRoute(openMenuRoute)}
                >
                  Route entfernen
                </button>
              </div>,
              document.body,
            )}
          {tooltipRoute && tooltip && tooltipMetrics && createPortal(
            <div
              className="route-details-tooltip"
              id={`route-details-${tooltipRoute.id}`}
              role="tooltip"
              style={{ top: tooltip.top, left: tooltip.left }}
            >
              <strong>{tooltipRoute.name}</strong>
              <span className="route-details-tooltip-meta">
                {tooltipRoute.gpxType ?? (tooltipRoute.type === 'hiking' ? 'Wandern' : 'Radfahren')}
                {!tooltipRoute.editable && ' · Schreibgeschützt'}
              </span>
              <span>{tooltipMetrics.distance} {units.distance}</span>
              <span>{tooltipMetrics.duration}</span>
              <span>↗ {tooltipMetrics.ascent} {units.elevation}</span>
              <span>↘ {tooltipMetrics.descent} {units.elevation}</span>
            </div>,
            document.body,
          )}
    </>
  )
}
