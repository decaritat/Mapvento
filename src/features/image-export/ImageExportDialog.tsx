import { createPortal } from 'react-dom'
import { toCanvas } from 'html-to-image'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatDistanceAxis, formatRouteMetrics, getDistanceScale, getElevationScale, routeMetrics } from '../../domain/routeMetrics'
import type { ProjectFile, Route } from '../../domain/routeModel'
import { distanceInUnit, elevationInUnit, type Units } from '../../domain/settings'
import { formatNumber } from '../../domain/numberFormat'
import type { Place } from '../osm-places/places'
import { layers } from '../../domain/mapLayers'
import { imageExportFilename, exportImageSize, exportResolution, MAX_EXPORT_IMAGE_PIXELS, MAX_EXPORT_IMAGE_SIDE, normalizeMetersPerPixelDraft, parseMetersPerPixelDraft, visibleMetersPerPixel, WARN_EXPORT_IMAGE_PIXELS } from './exportLayout'
import { MapExportPreview, type ExportMode, type ExportOverlayOptions, type MapExportPreviewHandle } from '../../integrations/map/MapExportPreview'
import type { MapExportView } from '../../integrations/map/mapExportView'
import { saveImageExports, type ImageExportFile } from './imageExportAdapter'
import { recordApplicationIssue } from '../../integrations/desktop/applicationLogging'
import type { ExportContext } from '../project-files/dialogHistory'
import './ImageExportDialog.css'

type Props = {
  project: ProjectFile
  route: Route
  sourceView: MapExportView | null
  layerId: string
  places: Place[]
  units: Units
  getExportContext?: () => ExportContext
  onClose: () => void
}

type ImageFormat = 'png' | 'jpg'

const INITIAL_OVERLAYS: ExportOverlayOptions = {
  northArrow: true,
  scale: true,
  projectPois: false,
  osmPlaces: false,
  routeWaypoints: false,
  startEnd: true,
  distanceMarkers: false,
  otherRoutes: false,
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Das Kartenbild konnte nicht erstellt werden.'))
    }, type, quality)
  })
}

function formatResolution(value: number) {
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}

function createStatsCanvas(route: Route, units: Units) {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 372
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Der Bildexport wird von diesem Browser nicht unterstützt.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#18212b'
  context.font = 'bold 28px sans-serif'
  context.fillText(route.name || 'Route', 32, 54, canvas.width - 64)
  context.font = '18px sans-serif'
  context.fillStyle = '#57606a'
  context.fillText('Routenstatistik', 32, 78)
  const formatted = formatRouteMetrics(routeMetrics(route), units)
  const withUnit = (value: string, unit: string) => `${value} ${unit}`
  const metrics = [
    { label: 'Distanz', value: withUnit(formatted.distance, units.distance) },
    { label: units.duration === 'clock' ? 'Dauer (hh:mm)' : 'Dauer', value: formatted.duration },
    { label: 'Aufstieg', value: withUnit(formatted.ascent, units.elevation) },
    { label: 'Abstieg', value: withUnit(formatted.descent, units.elevation) },
    { label: 'Höchster Punkt', value: withUnit(formatted.high, units.elevation) },
    { label: 'Niedrigster Punkt', value: withUnit(formatted.low, units.elevation) },
  ]
  const margin = 32
  const columns = 2
  const columnGap = 24
  const columnWidth = (canvas.width - margin * 2 - columnGap) / columns
  const gridTop = 90
  const rowHeight = (canvas.height - margin - gridTop) / 3
  context.textAlign = 'left'
  metrics.forEach(({ label, value }, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    const x = margin + column * (columnWidth + columnGap)
    const y = gridTop + row * rowHeight
    context.fillStyle = '#57606a'
    context.font = '15px sans-serif'
    context.fillText(label, x, y + 30, columnWidth)
    context.fillStyle = '#18212b'
    context.font = 'bold 26px sans-serif'
    context.fillText(String(value), x, y + 75, columnWidth)
  })
  return canvas
}

function createElevationCanvas(route: Route, units: Units) {
  const canvas = document.createElement('canvas')
  canvas.width = 1400
  canvas.height = 610
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Der Bildexport wird von diesem Browser nicht unterstützt.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#18212b'
  context.font = 'bold 34px sans-serif'
  context.fillText(route.name || 'Route', 48, 62, canvas.width - 96)
  context.font = '22px sans-serif'
  context.fillStyle = '#57606a'
  context.fillText('Höhenprofil', 48, 102)

  const metrics = routeMetrics(route)
  const valid = metrics.elevations.map((elevation, index) => ({
    elevation: elevationInUnit(elevation, units.elevation),
    distance: distanceInUnit(metrics.distances[index], units.distance),
  })).filter((point) => Number.isFinite(point.elevation) && Number.isFinite(point.distance))
  if (valid.length < 2) {
    context.font = '20px sans-serif'
    context.fillStyle = '#57606a'
    context.fillText('Kein Höhenprofil verfügbar', 48, 170)
    return canvas
  }

  const elevationScale = getElevationScale(valid.map((point) => point.elevation))
  const distanceScale = getDistanceScale(valid[valid.length - 1].distance)
  const left = 100
  const top = 140
  const width = 1240
  const height = 340
  const baseline = top + height
  const yForElevation = (elevation: number) =>
    top + (elevationScale.max - elevation) / (elevationScale.max - elevationScale.min) * height
  const xForDistance = (distance: number) => left + distance / distanceScale.max * width

  context.font = '15px sans-serif'
  context.fillStyle = '#57606a'
  for (let value = elevationScale.min; value <= elevationScale.max; value += elevationScale.step) {
    const y = yForElevation(value)
    context.strokeStyle = '#d8dee4'
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(left, y)
    context.lineTo(left + width, y)
    context.stroke()
    context.textAlign = 'right'
    context.fillText(formatNumber(value), left - 12, y + 5)
  }
  distanceScale.ticks.forEach((distance, index) => {
    const x = xForDistance(distance)
    context.strokeStyle = '#57606a'
    context.beginPath()
    context.moveTo(x, baseline)
    context.lineTo(x, baseline + 6)
    context.stroke()
    context.textAlign = index === 0 ? 'left' : index === distanceScale.ticks.length - 1 ? 'right' : 'center'
    context.fillText(
      distanceScale.step < 0.1
        ? formatNumber(distance, 0, Math.min(6, Math.max(1, Math.ceil(-Math.log10(distanceScale.step)))))
        : formatDistanceAxis(distance),
      x,
      baseline + 28,
    )
  })

  const sampleStep = Math.max(1, Math.ceil(valid.length / 1400))
  const sampled = valid.filter((_, index) => index % sampleStep === 0)
  if (sampled[sampled.length - 1] !== valid[valid.length - 1]) sampled.push(valid[valid.length - 1])
  const last = valid[valid.length - 1]
  context.beginPath()
  sampled.forEach((point, index) => {
    const x = xForDistance(point.distance)
    const y = yForElevation(point.elevation)
    if (index === 0) context.moveTo(x, y)
    else context.lineTo(x, y)
  })
  context.lineTo(xForDistance(last.distance), baseline)
  context.lineTo(xForDistance(valid[0].distance), baseline)
  context.closePath()
  context.fillStyle = '#e5f5e1'
  context.fill()

  context.beginPath()
  sampled.forEach((point, index) => {
    const x = xForDistance(point.distance)
    const y = yForElevation(point.elevation)
    if (index === 0) context.moveTo(x, y)
    else context.lineTo(x, y)
  })
  context.strokeStyle = '#2da44e'
  context.lineWidth = 4
  context.lineJoin = 'round'
  context.lineCap = 'round'
  context.stroke()

  context.fillStyle = '#57606a'
  context.font = '16px sans-serif'
  context.textAlign = 'center'
  context.fillText(`Entfernung (${units.distance})`, left + width / 2, canvas.height - 24)
  context.save()
  context.translate(28, top + height / 2)
  context.rotate(-Math.PI / 2)
  context.fillText(`Höhe (${units.elevation})`, 0, 0)
  context.restore()
  return canvas
}

function getImageType(format: ImageFormat) {
  return format === 'jpg' ? 'image/jpeg' : 'image/png'
}

export function ImageExportDialog({ project, route, sourceView, layerId, places, units, getExportContext, onClose }: Props) {
  const [mode, setMode] = useState<ExportMode>('current')
  const [format, setFormat] = useState<ImageFormat>('png')
  const [overlays, setOverlays] = useState(INITIAL_OVERLAYS)
  const [exportStats, setExportStats] = useState(false)
  const [exportElevation, setExportElevation] = useState(false)
  const [viewport, setViewport] = useState<MapExportView | null>(null)
  const [metersPerPixel, setMetersPerPixel] = useState<number | null>(null)
  const [resolutionInput, setResolutionInput] = useState('')
  const [tileState, setTileState] = useState({ loading: true, errors: 0 })
  const [allowIncomplete, setAllowIncomplete] = useState(false)
  const [allowLarge, setAllowLarge] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const previewRef = useRef<MapExportPreviewHandle>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const defaultKeyRef = useRef('')
  const baseLayer = layers.find((layer) => layer.id === layerId) ?? layers[0]

  const availableMetersPerPixel = useMemo(() => {
    if (!viewport) return 0
    const latitude = Math.min(85, Math.max(-85, viewport.center[1]))
    const nativeZoomDetail = 40075016.68557849 * Math.cos(latitude * Math.PI / 180) /
      (256 * 2 ** baseLayer.maxNativeZoom)
    const devicePixelRatio = Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1
    return Math.max(
      visibleMetersPerPixel(viewport.extent, viewport.width, devicePixelRatio),
      nativeZoomDetail,
    )
  }, [baseLayer.maxNativeZoom, viewport])

  const resolution = useMemo(() => viewport
    ? exportResolution(viewport.extent, baseLayer.maxNativeZoom, availableMetersPerPixel)
    : null, [availableMetersPerPixel, baseLayer.maxNativeZoom, viewport])

  useEffect(() => {
    if (!viewport || !resolution) return
    const key = `${mode}:${viewport.width}:${viewport.height}:${viewport.zoom.toFixed(3)}:${viewport.extent.left}:${viewport.extent.top}:${viewport.extent.right}:${viewport.extent.bottom}`
    if (defaultKeyRef.current === key) return
    defaultKeyRef.current = key
    setMetersPerPixel(resolution.defaultMetersPerPixel)
    setResolutionInput(resolution.defaultMetersPerPixel.toFixed(2))
    setAllowLarge(false)
  }, [mode, resolution, viewport])

  const imageSize = useMemo(() => {
    if (!viewport || !metersPerPixel) return null
    return exportImageSize(
      viewport.extent,
      baseLayer.maxNativeZoom,
      metersPerPixel,
      availableMetersPerPixel,
    )
  }, [availableMetersPerPixel, baseLayer.maxNativeZoom, metersPerPixel, viewport])

  const pixelCount = imageSize ? imageSize.width * imageSize.height : 0
  const tooLarge = Boolean(imageSize && (
    imageSize.width > MAX_EXPORT_IMAGE_SIDE ||
    imageSize.height > MAX_EXPORT_IMAGE_SIDE ||
    pixelCount > MAX_EXPORT_IMAGE_PIXELS
  ))
  const needsLargeConfirmation = pixelCount > WARN_EXPORT_IMAGE_PIXELS
  const canExport = Boolean(
    viewport && imageSize && !tooLarge && !tileState.loading &&
    (!tileState.errors || allowIncomplete) &&
    (!needsLargeConfirmation || allowLarge) &&
    !isExporting,
  )

  useEffect(() => {
    const dialog = dialogRef.current
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isExporting) onClose()
    }
    dialog?.focus()
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [isExporting, onClose])

  function updateOverlay<K extends keyof ExportOverlayOptions>(key: K, value: boolean) {
    setOverlays((current) => ({ ...current, [key]: value }))
  }

  function commitResolutionInput() {
    const next = resolution
      ? parseMetersPerPixelDraft(resolutionInput, resolution.minimum)
      : null
    if (next === null) {
      setResolutionInput(metersPerPixel?.toFixed(2) ?? '')
      return
    }
    setMetersPerPixel(next)
    setResolutionInput(next.toFixed(2))
    setAllowLarge(false)
  }

  async function createImageFiles(filenames: string[]): Promise<ImageExportFile[]> {
    const target = previewRef.current?.getCaptureTarget()
    if (!target?.ready || !imageSize || !viewport) {
      throw new Error('Die Kartenvorschau ist noch nicht bereit.')
    }
    if (target.tileErrors && !allowIncomplete) {
      throw new Error('Bestätige zuerst ausdrücklich den Export mit fehlenden Kartenkacheln.')
    }
    const { container } = target
    const pixelRatio = imageSize.width / viewport.width
    const previewTransform = container.style.transform
    let screenshot: HTMLCanvasElement
    container.style.transform = 'none'
    try {
      screenshot = await toCanvas(container, { pixelRatio })
    } finally {
      container.style.transform = previewTransform
    }
    const imageCanvas = document.createElement('canvas')
    imageCanvas.width = imageSize.width
    imageCanvas.height = imageSize.height
    const context = imageCanvas.getContext('2d')
    if (!context) throw new Error('Der Bildexport wird von diesem Browser nicht unterstützt.')
    context.drawImage(screenshot, 0, 0, imageCanvas.width, imageCanvas.height)

    const type = getImageType(format)
    const blobs = [await canvasBlob(imageCanvas, type, format === 'jpg' ? 0.95 : undefined)]
    if (exportStats) blobs.push(await canvasBlob(createStatsCanvas(route, units), type, format === 'jpg' ? 0.95 : undefined))
    if (exportElevation) blobs.push(await canvasBlob(createElevationCanvas(route, units), type, format === 'jpg' ? 0.95 : undefined))
    return blobs.map((blob, index) => ({ filename: filenames[index], blob }))
  }

  async function exportImages() {
    if (!canExport || !imageSize) return
    setIsExporting(true)
    setError('')
    setMessage('')
    const extension = format === 'jpg' ? 'jpg' : 'png'
    const date = new Date()
    const filenames = [
      imageExportFilename(route.name, date, '', extension),
      ...(exportStats ? [imageExportFilename(route.name, date, '_Stats', extension)] : []),
      ...(exportElevation ? [imageExportFilename(route.name, date, '_Elevation', extension)] : []),
    ]
    try {
      const saveMode = await saveImageExports(filenames, () => createImageFiles(filenames), getExportContext?.())
      if (saveMode === 'download') {
        setMessage('Der Browser hat die Bilder in den eingestellten Download-Ordner gelegt.')
      } else {
        onClose()
      }
    } catch (saveError) {
      if (saveError instanceof DOMException && saveError.name === 'AbortError') {
        setMessage('Speichern abgebrochen.')
      } else {
        recordApplicationIssue(saveError instanceof Error ? saveError.message : String(saveError), 'image-export')
        setError(saveError instanceof Error ? saveError.message : 'Die Bilder konnten nicht gespeichert werden.')
      }
    } finally {
      setIsExporting(false)
    }
  }

  return createPortal(
    <div className="image-export-backdrop">
      <section
        className="image-export-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-export-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <header className="image-export-header">
          <div>
            <p className="image-export-eyebrow">Route exportieren</p>
            <h2 id="image-export-title">Karte als Bild speichern</h2>
            <p>{route.name || 'Unbenannte Route'}</p>
          </div>
          <button type="button" className="image-export-close" onClick={onClose} aria-label="Schließen">×</button>
        </header>

        <div className="image-export-body">
          <div className="image-export-preview-column">
            <div className="image-export-preview-heading">
              <strong>Vorschau</strong>
              <span>{mode === 'current' ? 'Aktuelle Ansicht' : 'Gesamte Route'}</span>
            </div>
            <MapExportPreview
              ref={previewRef}
              sourceView={sourceView}
              project={project}
              route={route}
              layerId={layerId}
              mode={mode}
              units={units}
              places={places}
              overlays={overlays}
              onViewportChange={setViewport}
              onTileStateChange={setTileState}
            />
            <div className="image-export-preview-status" aria-live="polite">
              {tileState.loading && <span>Kartenkacheln werden geladen …</span>}
              {viewport && !tileState.loading && !tileState.errors && <span>Vorschau bereit</span>}
              {tileState.errors > 0 && (
                <span className="image-export-error">
                  {tileState.errors} Kartenkachel{tileState.errors === 1 ? '' : 'n'} fehlgeschlagen.
                  <button type="button" onClick={() => previewRef.current?.retryTiles()}>Erneut laden</button>
                </span>
              )}
            </div>
          </div>

          <div className="image-export-controls">
            <fieldset>
              <legend>Ansicht</legend>
              <label><input type="radio" name="image-export-mode" checked={mode === 'current'} onChange={() => setMode('current')} /> Aktuelle Ansicht</label>
              <label><input type="radio" name="image-export-mode" checked={mode === 'route'} onChange={() => setMode('route')} /> Gesamte Route</label>
            </fieldset>

            <fieldset className="image-export-format">
              <legend>Format</legend>
              <label>
                <input type="radio" name="image-export-format" checked={format === 'png'} onChange={() => setFormat('png')} />
                PNG
              </label>
              <label>
                <input type="radio" name="image-export-format" checked={format === 'jpg'} onChange={() => setFormat('jpg')} />
                JPG
              </label>
            </fieldset>
            <div className="image-export-control-row">
              <label htmlFor="image-export-resolution">Auflösung (m/px)</label>
              <input
                id="image-export-resolution"
                type="text"
                inputMode="decimal"
                value={resolutionInput}
                onBlur={commitResolutionInput}
                onChange={(event) => {
                  const next = normalizeMetersPerPixelDraft(event.target.value)
                  if (next !== null) setResolutionInput(next)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                }}
              />
            </div>
            {resolution && (
              <p className="image-export-resolution-note">
                1 px = {formatResolution(metersPerPixel ?? resolution.defaultMetersPerPixel)} m
              </p>
            )}
            {imageSize && (
              <p className="image-export-dimensions">
                Bildgröße: {imageSize.width.toLocaleString('de-DE')} × {imageSize.height.toLocaleString('de-DE')} px
              </p>
            )}
            <fieldset className="image-export-overlays">
              <legend>Karten-Overlays</legend>
              <label><input type="checkbox" checked={overlays.northArrow} onChange={(event) => updateOverlay('northArrow', event.target.checked)} /> Nordpfeil</label>
              <label><input type="checkbox" checked={overlays.scale} onChange={(event) => updateOverlay('scale', event.target.checked)} /> Maßstab</label>
              <label><input type="checkbox" checked={overlays.projectPois} onChange={(event) => updateOverlay('projectPois', event.target.checked)} /> Projekt-POIs</label>
              <label><input type="checkbox" checked={overlays.osmPlaces} onChange={(event) => updateOverlay('osmPlaces', event.target.checked)} /> OSM-Orte</label>
              <label><input type="checkbox" checked={overlays.routeWaypoints} onChange={(event) => updateOverlay('routeWaypoints', event.target.checked)} /> Routenknotenpunkte</label>
              <label><input type="checkbox" checked={overlays.startEnd} onChange={(event) => updateOverlay('startEnd', event.target.checked)} /> Start- und Endpunkt</label>
              <label><input type="checkbox" checked={overlays.distanceMarkers} onChange={(event) => updateOverlay('distanceMarkers', event.target.checked)} /> Distanzmarker</label>
              <label><input type="checkbox" checked={overlays.otherRoutes} onChange={(event) => updateOverlay('otherRoutes', event.target.checked)} /> Weitere Routen</label>
            </fieldset>

            <fieldset>
              <legend>Zusatzbilder</legend>
              <label><input type="checkbox" checked={exportStats} onChange={(event) => setExportStats(event.target.checked)} /> Routenstatistik</label>
              <label><input type="checkbox" checked={exportElevation} onChange={(event) => setExportElevation(event.target.checked)} /> Höhenprofil</label>
            </fieldset>
          </div>
        </div>

        <footer className="image-export-footer">
          <div className="image-export-messages" aria-live="polite">
            {tileState.errors > 0 && (
              <label className="image-export-confirmation">
                <input type="checkbox" checked={allowIncomplete} onChange={(event) => setAllowIncomplete(event.target.checked)} />
                Unvollständige Karte trotzdem exportieren
              </label>
            )}
            {needsLargeConfirmation && !tooLarge && (
              <label className="image-export-confirmation">
                <input type="checkbox" checked={allowLarge} onChange={(event) => setAllowLarge(event.target.checked)} />
                Großes Bild mit {pixelCount.toLocaleString('de-DE')} Pixeln erstellen
              </label>
            )}
            {tooLarge && <span className="image-export-error">Bild überschreitet die sichere maximale Größe. Erhöhe m/px.</span>}
            {error && <span className="image-export-error">{error}</span>}
            {message && <span>{message}</span>}
          </div>
          <div className="image-export-actions">
            <button type="button" className="image-export-cancel" onClick={onClose} disabled={isExporting}>Abbrechen</button>
            <button type="button" className="image-export-save" onClick={() => void exportImages()} disabled={!canExport}>
              {isExporting ? 'Exportiere …' : 'Bilder speichern'}
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
