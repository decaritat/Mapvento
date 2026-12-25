import { useEffect, useMemo, useRef, useState } from 'react'
import type { PoiSelection } from '../../app/appTypes'
import type { MapPoint, ProjectFile } from '../../domain/routeModel'
import { defaultPoiIcon } from '../../domain/poiIconIds'
import { getPoiIcon, poiIconSvg, POI_ICON_CATEGORIES } from '../../integrations/map/poiIcons'
import './PoiList.css'

type Panel = 'search' | 'filter' | 'sort'
type SortBy = 'name' | 'route' | 'category'
const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true })

function categoryFor(point: MapPoint) {
  const iconId = point.icon ?? defaultPoiIcon
  return POI_ICON_CATEGORIES.find((category) =>
    category.icons.some((icon) => icon.id === iconId),
  )
}

export function PoiList({
  project,
  compact,
  selectedPoi,
  onSelectPoi,
  onRouteAssignment,
  onToggleVisibility,
}: {
  project: ProjectFile
  compact: boolean
  selectedPoi: PoiSelection | null
  onSelectPoi: (point: MapPoint) => void
  onRouteAssignment: (pointId: string, routeId: string, assigned: boolean) => void
  onToggleVisibility: (pointId: string) => void
}) {
  const [query, setQuery] = useState('')
  const [routeFilter, setRouteFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [openPanel, setOpenPanel] = useState<Panel | null>(null)
  const [sortBy, setSortBy] = useState<SortBy>('name')
  const [ascending, setAscending] = useState(true)
  const [handledMapSelection, setHandledMapSelection] = useState<PoiSelection | null>(null)
  const activeRouteFilter = routeFilter === 'all' || routeFilter === 'unassigned' ||
    project.routes.some((route) => route.id === routeFilter) ? routeFilter : 'all'
  const activeFilters = Number(activeRouteFilter !== 'all') + Number(categoryFilter !== 'all')
  const searchInput = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const selectedEntryRef = useRef<HTMLElement>(null)
  const scrolledMapSelection = useRef<PoiSelection | null>(null)
  useEffect(() => {
    if (openPanel === 'search' && !compact) searchInput.current?.focus()
  }, [compact, openPanel])
  if (selectedPoi?.source === 'map' && handledMapSelection !== selectedPoi) {
    setHandledMapSelection(selectedPoi)
    const point = project.points.find((item) => item.id === selectedPoi.pointId)
    if (point) {
      if (query.trim() && !point.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) setQuery('')
      if ((activeRouteFilter === 'unassigned' && point.routeIds.length > 0) ||
        (activeRouteFilter !== 'all' && activeRouteFilter !== 'unassigned' && !point.routeIds.includes(activeRouteFilter))) setRouteFilter('all')
      if (categoryFilter !== 'all' && categoryFor(point)?.id !== categoryFilter) setCategoryFilter('all')
    }
  }
  const routesById = useMemo(() => new Map(project.routes.map((route) => [route.id, route.name])), [project.routes])
  const filteredPoints = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    const points = project.points.filter((point) => {
      if (normalizedQuery && !point.name.toLocaleLowerCase().includes(normalizedQuery)) return false
      if (activeRouteFilter === 'unassigned' && point.routeIds.length > 0) return false
      if (activeRouteFilter !== 'all' && activeRouteFilter !== 'unassigned' && !point.routeIds.includes(activeRouteFilter)) return false
      return categoryFilter === 'all' || categoryFor(point)?.id === categoryFilter
    })
    const sortKey = (point: MapPoint): string | undefined => {
      if (sortBy === 'name') return point.name
      if (sortBy === 'category') return categoryFor(point)?.label
      return point.routeIds.map((id) => routesById.get(id)).filter((name): name is string => name !== undefined)
        .sort(collator.compare)[0]
    }
    return points.sort((a, b) => {
      const aKey = sortKey(a)
      const bKey = sortKey(b)
      if (aKey === undefined || bKey === undefined) {
        return aKey === bKey ? collator.compare(a.name, b.name) : aKey === undefined ? 1 : -1
      }
      return (ascending ? 1 : -1) * collator.compare(aKey, bKey) || collator.compare(a.name, b.name)
    })
  }, [activeRouteFilter, ascending, categoryFilter, project.points, query, routesById, sortBy])

  useEffect(() => {
    if (!selectedPoi || selectedPoi.source !== 'map' || scrolledMapSelection.current === selectedPoi) return
    const list = listRef.current
    const entry = selectedEntryRef.current
    if (!list || !entry) return
    const listBounds = list.getBoundingClientRect()
    const entryBounds = entry.getBoundingClientRect()
    if (entryBounds.top < listBounds.top) list.scrollTop += entryBounds.top - listBounds.top
    else if (entryBounds.bottom > listBounds.bottom) list.scrollTop += entryBounds.bottom - listBounds.bottom
    scrolledMapSelection.current = selectedPoi
  }, [selectedPoi, filteredPoints])

  function togglePanel(panel: Panel) {
    setOpenPanel((current) => current === panel ? null : panel)
  }

  return (
    <section className={`poi-list-section ${compact ? 'compact' : ''}`} aria-labelledby="poi-list-heading">
      <div className="poi-list-heading">
        <h2 id="poi-list-heading">POIs</h2>
        <span aria-label={`${project.points.length} POIs`}>{project.points.length}</span>
      </div>
      {!compact && (
        <div className="poi-controls">
          <div className="poi-toolbar" role="group" aria-label="POIs suchen, filtern und sortieren">
            <button type="button" className="poi-tool" aria-label="POI-Suche" title="POIs suchen"
              aria-description={query.trim() ? 'Suche aktiv' : undefined}
              aria-expanded={openPanel === 'search'} aria-controls="poi-search-panel" onClick={() => togglePanel('search')}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></svg>
              <span>Suche</span>
              {query.trim() && <span className="poi-tool-dot" aria-label="Suche aktiv" />}
            </button>
            <button type="button" className="poi-tool" aria-label="POI-Filter" title="POIs filtern"
              aria-description={activeFilters > 0 ? `${activeFilters} Filter aktiv` : undefined}
              aria-expanded={openPanel === 'filter'} aria-controls="poi-filter-panel" onClick={() => togglePanel('filter')}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M5.5 10h9M8 15h4" /><circle cx="7" cy="5" r="1.5" /><circle cx="12" cy="10" r="1.5" /></svg>
              <span>Filter</span>
              {activeFilters > 0 && <span className="poi-tool-count" aria-label={`${activeFilters} Filter aktiv`}>{activeFilters}</span>}
            </button>
            <button type="button" className="poi-tool" aria-label="POI-Sortierung" title="POIs sortieren"
              aria-expanded={openPanel === 'sort'} aria-controls="poi-sort-panel" onClick={() => togglePanel('sort')}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4v12m-3-3 3 3 3-3M11 5h6M11 9h4M11 13h2" /></svg>
              <span>Sortieren</span>
            </button>
          </div>
          {openPanel === 'search' && (
            <div className="poi-control-panel" id="poi-search-panel">
              <input ref={searchInput} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                aria-label="POIs nach Namen suchen" placeholder="POI suchen" />
            </div>
          )}
          {openPanel === 'filter' && (
            <div className="poi-control-panel" id="poi-filter-panel">
              <label>
                <span>Tour</span>
                <select aria-label="POIs nach Tour filtern" value={activeRouteFilter} onChange={(event) => setRouteFilter(event.target.value)}>
                  <option value="all">Alle Touren</option>
                  <option value="unassigned">Unzugeordnet</option>
                  {project.routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
                </select>
              </label>
              <label>
                <span>Symbolkategorie</span>
                <select aria-label="POIs nach Symbolkategorie filtern" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                  <option value="all">Alle Kategorien</option>
                  {POI_ICON_CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
                </select>
              </label>
              {activeFilters > 0 && <button className="poi-clear-filters" type="button" onClick={() => { setRouteFilter('all'); setCategoryFilter('all') }}>Filter zurücksetzen</button>}
            </div>
          )}
          {openPanel === 'sort' && (
            <div className="poi-control-panel" id="poi-sort-panel">
              <label>
                <span>Sortieren nach</span>
                <select aria-label="POIs sortieren nach" value={sortBy} onChange={(event) => {
                  const value = event.target.value
                  if (value === 'name' || value === 'route' || value === 'category') setSortBy(value)
                }}>
                  <option value="name">Name</option>
                  <option value="route">Tour</option>
                  <option value="category">Symbolkategorie</option>
                </select>
              </label>
              <button type="button" className="poi-sort-direction" onClick={() => setAscending((value) => !value)}
                aria-label={`Sortierreihenfolge: ${ascending ? 'aufsteigend' : 'absteigend'}`}
                title="Sortierreihenfolge umkehren">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d={ascending ? 'M10 16V4M6 8l4-4 4 4' : 'M10 4v12m-4-4 4 4 4-4'} /></svg>
                {ascending ? 'Aufsteigend' : 'Absteigend'}
              </button>
            </div>
          )}
          {(query.trim() || activeFilters > 0) && <p className="poi-results" role="status">{filteredPoints.length} von {project.points.length} POIs</p>}
        </div>
      )}
      <div className="poi-list" ref={listRef}>
        {filteredPoints.length === 0
          ? <p className="poi-list-empty">{project.points.length ? 'Keine passenden POIs gefunden.' : 'Noch keine POIs im Projekt.'}</p>
          : filteredPoints.map((point) => {
            const category = categoryFor(point)
            return (
              <article className={`poi-list-entry${selectedPoi?.pointId === point.id ? ' selected' : ''}`}
                key={point.id} ref={selectedPoi?.pointId === point.id ? selectedEntryRef : undefined}>
                <button type="button" className="poi-list-entry-main" aria-pressed={selectedPoi?.pointId === point.id}
                  onClick={() => onSelectPoi(point)}>
                  <span className="poi-list-icon" aria-hidden="true"
                    dangerouslySetInnerHTML={{ __html: poiIconSvg(getPoiIcon(point.icon)) }} />
                  <span className="poi-list-entry-content">
                    <strong title={point.name || 'Unbenannter POI'}>{point.name || 'Unbenannter POI'}</strong>
                    <span className="poi-list-entry-meta">
                      <span>{category?.label ?? 'Ohne Symbolkategorie'}</span>
                      {point.editable === false && <span className="lock-badge">Schreibgeschützt</span>}
                    </span>
                  </span>
                </button>
                <div className="poi-list-actions">
                  <button type="button" className="route-action-button poi-visibility"
                    aria-label={`${point.name || 'Unbenannter POI'}: POI ${point.hidden ? 'einblenden' : 'ausblenden'}`}
                    title={`POI ${point.hidden ? 'einblenden' : 'ausblenden'}`}
                    onClick={() => onToggleVisibility(point.id)}>
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" />
                      <circle cx="10" cy="10" r="2.5" />
                      {point.hidden && <path d="M3 3l14 14" strokeWidth="2" />}
                    </svg>
                  </button>
                  <details className="poi-list-assignment">
                    <summary aria-label={`Touren für ${point.name || 'unbenannter POI'} zuordnen`}>Touren</summary>
                    <fieldset>
                      <legend>Touren für {point.name || 'unbenannter POI'}</legend>
                      {project.routes.length
                        ? project.routes.map((route) => (
                          <label key={route.id}>
                            <input
                              type="checkbox"
                              checked={point.routeIds.includes(route.id)}
                              onChange={(event) => onRouteAssignment(point.id, route.id, event.target.checked)}
                            />
                            {route.name}
                          </label>
                        ))
                        : <span>Lege zuerst eine Route an.</span>}
                    </fieldset>
                  </details>
                </div>
              </article>
            )
          })}
      </div>
    </section>
  )
}
