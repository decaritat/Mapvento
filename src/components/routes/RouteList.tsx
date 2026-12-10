import { createPortal } from 'react-dom'
import { useState } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { formatRouteMetrics, routeMetrics } from '../../domain/routeMetrics'
import type { Units } from '../../domain/settings'
import { DEFAULT_ROUTE_COLOR, getDisplayedRouteCoordinates, type ProjectFile, type Route } from '../../domain/routeModel'

type RouteMenu = { routeId: string; top: number; left: number }
export function RouteList({ project, openRouteMenu, setOpenRouteMenu, routeMenuRef, routeMenuPopoverRef,
  routeMenuButtonRef, routeCardRefs, selectRoute, focusRoute, cycleVisibility, openRouteActions, showRouteProperties, exportRoute, compact,
  openImageExport, confirmDeleteRoute, onCreateRoute, units }: {
  units: Units
  compact: boolean
  onCreateRoute: () => void
  project: ProjectFile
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
            {project.routes.map((route) => {
              const metrics = routeMetrics(route)
              const display = formatRouteMetrics(metrics, units)
              const active = route.id === project.activeRouteId
              const visibility = route.visibility ?? 'visible'
              const visibilityAction = visibility === 'visible'
                ? 'Route grau darstellen'
                : visibility === 'muted'
                  ? 'Route ausblenden'
                  : 'Route vollständig einblenden'
              const visibilityDescription = visibility === 'visible'
                ? 'Aktuell vollständig sichtbar'
                : visibility === 'muted'
                  ? 'Aktuell grau dargestellt'
                  : 'Aktuell ausgeblendet'
              const routeType = route.gpxType ?? (route.type === 'hiking' ? 'Wandern' : 'Radfahren')
              return (
                <div className={`route-entry ${active ? 'selected' : ''}`} key={route.id}>
                  <div
                    className={`route-card ${active ? 'selected' : ''}`}
                    ref={(element) => {
                      if (element) routeCardRefs.current.set(route.id, element)
                      else routeCardRefs.current.delete(route.id)
                    }}
                  >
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
                      <button
                        className="route-action-button"
                        type="button"
                        aria-label={`${route.name}: ${visibilityAction}`}
                        aria-description={visibilityDescription}
                        title={visibilityAction}
                        onClick={() => cycleVisibility(route)}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          {visibility === 'muted' && (
                            <path d="M2 10c2-3.3 4.7-5 8-5v10c-3.3 0-6-1.7-8-5Z" fill="currentColor" fillOpacity="0.7" stroke="none" />
                          )}
                          <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" />
                          <circle cx="10" cy="10" r="2.5" />
                          {visibility === 'hidden' && <path d="M3 3l14 14" strokeWidth="2" />}
                        </svg>
                      </button>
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
                {openMenuRoute.editable && (
                  <button
                    className="route-menu-item"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenRouteMenu(null)
                      void exportRoute(openMenuRoute)
                    }}
                  >
                    GPX exportieren
                  </button>
                )}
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
