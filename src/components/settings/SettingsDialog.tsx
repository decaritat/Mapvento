import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useModalFocus } from '../shared/useModalFocus'
import { layers, overlayLayers } from '../../domain/mapLayers'
import { DEFAULT_SETTINGS, distanceInKm, distanceInUnit, durationFormats, durationInUnit, isDurationFormat, parseSettings, type NewRouteDefaults, type Settings } from '../../domain/settings'
import { DISTANCE_MARKER_MIN_STEP_KM, DISTANCE_MARKER_MAX_STEP_KM, isValidDistanceMarkerStepKm } from '../../domain/distanceMarkerStep'
import { formatNumberInput, parseNumberInput } from '../../domain/numberFormat'
import { RouteColorControls } from '../routes/RouteColorControls'
import { ApplicationLoggingControls } from './ApplicationLoggingControls'
import './SettingsDialog.css'

type View = { latitude: number; longitude: number; zoom: number }

export function SettingsDialog({ settings, getMapView, onSave, onClose, desktop, onLoggingError }: {
  settings: Settings
  getMapView: () => View | null
  onSave: (settings: Settings) => string | null
  onClose: () => void
  desktop: boolean
  onLoggingError: (message: string) => void
}) {
  const [category, setCategory] = useState<'general' | 'start' | 'units' | 'newRoutes' | 'developer'>('general')
  const [draft, setDraft] = useState(settings)
  const [stepInput, setStepInput] = useState<{ text: string; invalid: boolean } | null>(null)
  const [latitude, setLatitude] = useState(formatNumberInput(settings.start.latitude))
  const [longitude, setLongitude] = useState(formatNumberInput(settings.start.longitude))
  const [zoom, setZoom] = useState(String(settings.start.zoom))
  const [error, setError] = useState('')
  const { dialogRef, onKeyDown } = useModalFocus<HTMLDivElement>(onClose)
  const { newRoutes, units: { distance } } = draft
  const manualMarkers = newRoutes.showDistanceMarkers && newRoutes.distanceMarkerMode === 'manual'
  const invalidStep = manualMarkers && stepInput?.invalid === true

  function updateNewRoutes(patch: Partial<NewRouteDefaults>) {
    setDraft((current) => ({ ...current, newRoutes: { ...current.newRoutes, ...patch } }))
  }

  function updateStep(text: string) {
    const parsed = parseNumberInput(text)
    const km = parsed === null ? null : distanceInKm(parsed, distance)
    if (isValidDistanceMarkerStepKm(km)) {
      updateNewRoutes({ distanceMarkerStepKm: km })
      setStepInput({ text, invalid: false })
    } else {
      setStepInput({ text, invalid: true })
    }
  }

  function setView(view: View) {
    setLatitude(formatNumberInput(view.latitude))
    setLongitude(formatNumberInput(view.longitude))
    setZoom(String(view.zoom))
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (invalidStep) {
      setCategory('newRoutes')
      setError('')
      return
    }
    try {
      if (!latitude.trim() || !longitude.trim() || !zoom.trim()) throw new Error('Bitte alle Werte für die Startposition eingeben.')
      const parsedLatitude = parseNumberInput(latitude)
      const parsedLongitude = parseNumberInput(longitude)
      if (parsedLatitude === null || parsedLongitude === null) throw new Error('Bitte gültige Dezimalzahlen für Breitengrad und Längengrad eingeben.')
      const next = parseSettings({ ...draft, start: { ...draft.start, latitude: parsedLatitude, longitude: parsedLongitude, zoom: Number(zoom) } })
      const saveError = onSave(next)
      if (saveError) { setError(saveError); return }
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ungültige Einstellungen.')
    }
  }

  return createPortal(
    <div className="settings-backdrop">
      <div className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} ref={dialogRef} onKeyDown={onKeyDown}>
        <header><h2 id="settings-title">Einstellungen</h2><button type="button" className="icon-button" aria-label="Einstellungen schließen" onClick={onClose}>×</button></header>
        <form onSubmit={save}>
          <div className="settings-body">
            <nav aria-label="Einstellungskategorien">
              <button className="action-button" type="button" aria-current={category === 'general' ? 'page' : undefined} onClick={() => setCategory('general')}>Allgemein</button>
              <button className="action-button" type="button" aria-current={category === 'start' ? 'page' : undefined} onClick={() => setCategory('start')}>Start</button>
              <button className="action-button" type="button" aria-current={category === 'units' ? 'page' : undefined} onClick={() => setCategory('units')}>Einheiten</button>
              <button className="action-button" type="button" aria-current={category === 'newRoutes' ? 'page' : undefined} onClick={() => setCategory('newRoutes')}>Neue Routen</button>
              <button className="action-button" type="button" aria-current={category === 'developer' ? 'page' : undefined} onClick={() => setCategory('developer')}>Entwicklung</button>
            </nav>
            <section className="settings-fields" key={category}>
              {category === 'general' ? <>
                <h3>Allgemein</h3>
                <p>Allgemeine Einstellungen für Mapvento.</p>
                <label className="settings-checkbox distance-marker-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={draft.general.checkForUpdates}
                    onChange={(event) => setDraft({
                      ...draft,
                      general: { ...draft.general, checkForUpdates: event.target.checked },
                    })}
                  />
                  <span className="distance-marker-switch" aria-hidden="true" />
                  Beim Programmstart nach Updates suchen
                </label>
              </> : category === 'start' ? <>
                <h3>Start</h3>
                <p>Diese Kartenansicht und Layer werden beim nächsten Programmstart verwendet.</p>
                <label>Basiskarte<select value={draft.start.layerId} onChange={(event) => setDraft({ ...draft, start: { ...draft.start, layerId: event.target.value } })}>
                  {layers.filter((layer) => !layer.requiresKey).map((layer) => <option key={layer.id} value={layer.id}>{layer.label}</option>)}
                </select></label>
                <div className="settings-overlay-row" role="group" aria-labelledby="settings-overlays-label">
                  <span id="settings-overlays-label">Overlays</span>
                  <div className="settings-overlays">{overlayLayers.filter((layer) => !layer.requiresKey).map((layer) =>
                  <label className="settings-checkbox distance-marker-toggle" key={layer.id}><input type="checkbox" role="switch" checked={draft.start.overlayIds.includes(layer.id)} onChange={(event) => setDraft({ ...draft, start: { ...draft.start, overlayIds: event.target.checked ? [...draft.start.overlayIds, layer.id] : draft.start.overlayIds.filter((id) => id !== layer.id) } })} /><span className="distance-marker-switch" aria-hidden="true" />{layer.label}</label>
                  )}</div>
                </div>
                <div className="settings-position" role="group" aria-labelledby="settings-position-title">
                  <h4 id="settings-position-title">Kartenposition beim Start</h4>
                  <div className="settings-position-values">
                    <label>Breitengrad<input type="text" inputMode="decimal" value={latitude} onChange={(event) => setLatitude(event.target.value)} /></label>
                    <label>Längengrad<input type="text" inputMode="decimal" value={longitude} onChange={(event) => setLongitude(event.target.value)} /></label>
                    <label>Zoom<input type="number" step="1" min="0" max="19" value={zoom} onChange={(event) => setZoom(event.target.value)} /></label>
                  </div>
                  <button className="action-button" type="button" onClick={() => { const view = getMapView(); if (view) { setView(view); setError('') } else setError('Die Kartenansicht ist nicht verfügbar.') }}>Aktuelle Kartenposition übernehmen</button>
                </div>
              </> : category === 'units' ? <>
                <h3>Einheiten</h3>
                <p>Wähle die Anzeigeeinheiten für Karte, Höhenprofil und Routenstatistiken.</p>
                <label>Distanz<select value={distance} onChange={(event) => {
                  if (!stepInput?.invalid) setStepInput(null)
                  setDraft({ ...draft, units: { ...draft.units, distance: event.target.value === 'mi' ? 'mi' : 'km' } })
                }}><option value="km">Kilometer (km)</option><option value="mi">Meilen (mi)</option></select></label>
                <label>Höhe<select value={draft.units.elevation} onChange={(event) => setDraft({ ...draft, units: { ...draft.units, elevation: event.target.value === 'ft' ? 'ft' : 'm' } })}><option value="m">Meter (m)</option><option value="ft">Fuß (ft)</option></select></label>
                <label>Dauer<select value={draft.units.duration} onChange={(event) => {
                  const value = event.target.value
                  if (isDurationFormat(value)) setDraft({ ...draft, units: { ...draft.units, duration: value } })
                }}>{durationFormats.map((format) => <option key={format.value} value={format.value}>{format.label} ({durationInUnit(402, format.value)})</option>)}</select></label>
              </> : category === 'newRoutes' ? <>
                <h3>Neue Routen</h3>
                <p>Diese Vorgaben gelten für manuell angelegte Routen in allen Projekten.</p>
                <label>Routentyp<select value={newRoutes.type} onChange={(event) => {
                  updateNewRoutes({ type: event.target.value === 'cycling' ? 'cycling' : 'hiking' })
                }}>
                  <option value="hiking">Wandern</option>
                  <option value="cycling">Radfahren</option>
                </select></label>
                <RouteColorControls color={newRoutes.color} customColor={newRoutes.customColor} onChange={updateNewRoutes} />
                <label className="settings-checkbox distance-marker-toggle">
                  <input type="checkbox" role="switch" checked={newRoutes.showDistanceMarkers} onChange={(event) => {
                    if (!event.target.checked) setStepInput(null)
                    updateNewRoutes({ showDistanceMarkers: event.target.checked })
                  }} />
                  <span className="distance-marker-switch" aria-hidden="true" />
                  Abstandsmarker
                </label>
                <label>Markermodus<select value={newRoutes.distanceMarkerMode} disabled={!newRoutes.showDistanceMarkers} onChange={(event) => {
                  const mode = event.target.value === 'manual' ? 'manual' : 'auto'
                  if (mode === 'auto') setStepInput(null)
                  updateNewRoutes({ distanceMarkerMode: mode })
                }}>
                  <option value="auto">Automatisch</option>
                  <option value="manual">Manuell</option>
                </select></label>
                <label>Schrittweite ({distance})<input
                  className="settings-marker-step"
                  type="text"
                  inputMode="decimal"
                  value={stepInput?.text ?? formatNumberInput(distanceInUnit(newRoutes.distanceMarkerStepKm, distance))}
                  onChange={(event) => updateStep(event.target.value)}
                  disabled={!manualMarkers}
                  aria-invalid={invalidStep}
                  aria-describedby={invalidStep ? 'settings-marker-error' : undefined}
                /></label>
                {invalidStep && <div id="settings-marker-error" className="field-error" role="alert">
                  Wert zwischen {formatNumberInput(distanceInUnit(DISTANCE_MARKER_MIN_STEP_KM, distance))} und {formatNumberInput(distanceInUnit(DISTANCE_MARKER_MAX_STEP_KM, distance))} {distance} eingeben.
                </div>}
              </> : <>
                <h3>Entwicklung</h3>
                <p>Optionen für die Diagnose und Analyse der Anwendung.</p>
                <label className="settings-checkbox distance-marker-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={draft.developer.applicationLogging}
                    onChange={(event) => setDraft({
                      ...draft,
                      developer: { ...draft.developer, applicationLogging: event.target.checked },
                    })}
                  />
                  <span className="distance-marker-switch" aria-hidden="true" />
                  Anwendungslogging
                </label>
                <ApplicationLoggingControls desktop={desktop} onError={onLoggingError} />
                <label className="settings-checkbox distance-marker-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={draft.developer.cacheDiagnostics}
                    onChange={(event) => setDraft({
                      ...draft,
                      developer: { ...draft.developer, cacheDiagnostics: event.target.checked },
                    })}
                  />
                  <span className="distance-marker-switch" aria-hidden="true" />
                  Cache-Diagnose
                </label>
                <label className="settings-checkbox distance-marker-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={draft.developer.placesDiagnostics}
                    onChange={(event) => setDraft({
                      ...draft,
                      developer: { ...draft.developer, placesDiagnostics: event.target.checked },
                    })}
                  />
                  <span className="distance-marker-switch" aria-hidden="true" />
                  Overpass-Diagnose
                </label>
                <p>Zeigt Anfrage-, Abbruch- und Cache-Status im OSM-Orte-Menü; keine Kartenkoordinaten, URLs oder Ortsdaten.</p>
              </>}
              <div className="settings-reset">
                <button className="action-button" type="button" onClick={() => {
                  if (category === 'start') { setDraft({ ...draft, start: DEFAULT_SETTINGS.start }); setView(DEFAULT_SETTINGS.start) }
                  else if (category === 'units') {
                    if (!stepInput?.invalid) setStepInput(null)
                    setDraft({ ...draft, units: DEFAULT_SETTINGS.units })
                  }
                  else if (category === 'newRoutes') { setDraft({ ...draft, newRoutes: DEFAULT_SETTINGS.newRoutes }); setStepInput(null) }
                  else if (category === 'developer') setDraft({ ...draft, developer: DEFAULT_SETTINGS.developer })
                  else setDraft({ ...draft, general: DEFAULT_SETTINGS.general })
                  setError('')
                }}>Standardeinstellungen wiederherstellen</button>
              </div>
            </section>
          </div>
          {error && <p className="settings-error" role="alert">{error}</p>}
          <footer><button className="action-button" type="button" onClick={onClose}>Abbrechen</button><button className="action-button primary" type="submit">Übernehmen</button></footer>
        </form>
      </div>
    </div>, document.body,
  )
}
