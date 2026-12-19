import { ExternalLink } from '../shared/ExternalLink'
import { useState } from 'react'
import { ROUTING_PROVIDER, routingProfileLabel } from '../../features/route-routing/brouter'
import { DISTANCE_MARKER_MIN_STEP_KM, DISTANCE_MARKER_MAX_STEP_KM, isValidDistanceMarkerStepKm } from '../../domain/routeMetrics'
import type { Route, RouteType } from '../../domain/routeModel'
import { distanceInKm, distanceInUnit, type Units } from '../../domain/settings'
import { formatNumberInput, parseNumberInput } from '../../domain/numberFormat'
import { useModalFocus } from '../shared/useModalFocus'

import { RouteColorControls } from './RouteColorControls'

export function RouteEditor({ route, top, left, updateRouteDraft, saveRouteProperties, close, units, restoreFocus }: {
  units: Units
  route: Route
  top: number
  left: number
  updateRouteDraft: (patch: Partial<Route>) => void
  saveRouteProperties: () => void
  close: () => void
  restoreFocus?: HTMLElement | null
}) {
    const { dialogRef, onKeyDown } = useModalFocus<HTMLElement>(close, {
      initialFocus: '.sidebar-route-input:not(:disabled)',
      restoreFocus,
    })
    const editorTop = `min(${top}px, calc(100vh - 160px))`
    const [stepInput, setStepInput] = useState(() =>
      formatNumberInput(distanceInUnit(route.distanceMarkerStepKm ?? 1, units.distance)),
    )
    const showDistanceMarkers = Boolean(route.showDistanceMarkers)
    const distanceMarkerMode = route.distanceMarkerMode === 'manual' ? 'manual' : 'auto'
    const manualDistanceMarkerInvalid =
      showDistanceMarkers &&
      distanceMarkerMode === 'manual' &&
      !isValidDistanceMarkerStepKm(route.distanceMarkerStepKm)
    return (
      <section
        ref={dialogRef}
        className="route-editor"
        role="dialog"
        aria-modal="true"
        aria-label={`Eigenschaften von ${route.name}`}
        style={{ top: editorTop, left: `min(${left}px, calc(100vw - 308px))`, maxHeight: `calc(100vh - ${editorTop} - 8px)` }}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="route-editor-heading">
          <span className="eyebrow">Routeneigenschaften</span>
          {!route.editable && (
            <span className="lock-badge" title="Diese Route ist schreibgeschützt">
              Schreibgeschützt
            </span>
          )}
        </div>
        <input
          className="sidebar-route-input"
          value={route.name}
          onChange={(event) => updateRouteDraft({ name: event.target.value })}
          disabled={!route.editable}
          aria-label="Routenname"
        />
        <textarea
          className="sidebar-route-description"
          value={route.description}
          onChange={(event) =>
            updateRouteDraft({ description: event.target.value.slice(0, 180) })
          }
          disabled={!route.editable}
          aria-label="Routenbeschreibung"
          placeholder="Routenbeschreibung"
          maxLength={180}
          rows={3}
        />
        <span className="route-description-length">{route.description.length}/180 Zeichen</span>
        {route.editable ? (
          <div className="route-editor-section">
            <div className="route-editor-section-header">
              <label className="route-editor-section-label" htmlFor={`route-type-${route.id}`}>
                Routentyp
              </label>
              <ExternalLink
                url={ROUTING_PROVIDER.attributionUrl}
                className="route-editor-provider-link"
                title={`Routing über ${ROUTING_PROVIDER.label} (${routingProfileLabel(route.type)})`}
              >
                via {ROUTING_PROVIDER.label}
              </ExternalLink>
            </div>
            <select
              id={`route-type-${route.id}`}
              value={route.type}
              onChange={(event) => updateRouteDraft({ type: event.target.value as RouteType })}
              aria-label="Routentyp"
            >
              <option value="hiking">Wandern</option>
              <option value="cycling">Radfahren</option>
            </select>
          </div>
        ) : route.gpxType ? (
          <div className="route-editor-section">
            <label className="route-editor-section-label" htmlFor={`route-type-${route.id}`}>
              Routentyp
            </label>
            <input
              id={`route-type-${route.id}`}
              className="sidebar-route-input"
              value={route.gpxType}
              readOnly
              aria-label="Routentyp (schreibgeschützt)"
            />
          </div>
        ) : null}
        <RouteColorControls color={route.color} customColor={route.customColor} onChange={updateRouteDraft} />
        <fieldset className="distance-marker-settings">
          <legend className="distance-marker-heading">
            <label className="distance-marker-toggle">
              <input
                type="checkbox"
                checked={showDistanceMarkers}
                onChange={(event) =>
                  updateRouteDraft({ showDistanceMarkers: event.target.checked })
                }
              />
              <span className="distance-marker-switch" aria-hidden="true" />
              <span>Abstandsmarker</span>
            </label>
            <span
              className="distance-marker-info"
              role="img"
              aria-label="Informationen zu Abstandsmarkern"
              title="Zeigt Entfernungsangaben entlang der Route an."
            >
              i
            </span>
          </legend>
          <div className={`distance-marker-options ${showDistanceMarkers ? '' : 'disabled'}`}>
            <label className="distance-marker-option">
              <input
                type="radio"
                name={`distance-marker-mode-${route.id}`}
                value="auto"
                checked={distanceMarkerMode === 'auto'}
                onChange={() => updateRouteDraft({ distanceMarkerMode: 'auto' })}
                disabled={!showDistanceMarkers}
              />
              <span>Anpassung an den Kartenmaßstab</span>
            </label>
            <label className="distance-marker-option">
              <input
                type="radio"
                name={`distance-marker-mode-${route.id}`}
                value="manual"
                checked={distanceMarkerMode === 'manual'}
                onChange={() => {
                  const step = isValidDistanceMarkerStepKm(route.distanceMarkerStepKm)
                    ? route.distanceMarkerStepKm
                    : 1
                  setStepInput(formatNumberInput(distanceInUnit(step, units.distance)))
                  updateRouteDraft({
                    distanceMarkerMode: 'manual',
                    distanceMarkerStepKm: step,
                  })
                }}
                disabled={!showDistanceMarkers}
              />
              <span>Anzeigen in Schritten von</span>
              <input
                className="distance-marker-step-input"
                type="text"
                inputMode="decimal"
                value={stepInput}
                onChange={(event) => {
                  const value = event.target.value
                  const parsed = parseNumberInput(value)
                  setStepInput(value)
                  updateRouteDraft({
                    distanceMarkerStepKm: parsed === null ? undefined : distanceInKm(parsed, units.distance),
                  })
                }}
                disabled={!showDistanceMarkers || distanceMarkerMode !== 'manual'}
                aria-invalid={manualDistanceMarkerInvalid}
                aria-label={`Manuelle Schrittweite in ${units.distance === 'km' ? 'Kilometern' : 'Meilen'}`}
              />
              <span>{units.distance}</span>
            </label>
            {manualDistanceMarkerInvalid && (
              <span className="field-error" role="alert">
                Wert zwischen {formatNumberInput(distanceInUnit(DISTANCE_MARKER_MIN_STEP_KM, units.distance))} und {formatNumberInput(distanceInUnit(DISTANCE_MARKER_MAX_STEP_KM, units.distance))} {units.distance}
                eingeben.
              </span>
            )}
          </div>
        </fieldset>
        <div className="route-editor-actions">
          <button
            className="route-editor-action cancel"
            type="button"
            onClick={() => close()}
            aria-label="Routeneigenschaften verwerfen und schließen"
            title="Abbrechen"
          >
            Abbrechen
          </button>
          <button
            className="route-editor-action save"
            type="button"
            onClick={saveRouteProperties}
            aria-label="Routeneigenschaften übernehmen"
            title="Übernehmen"
          >
            Übernehmen
          </button>
        </div>
      </section>
    )
  }
