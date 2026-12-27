import { useLayoutEffect, useRef, useState } from 'react'
import { useModalFocus } from '../../components/shared/useModalFocus'
import { createGpxExport, lacksOriginalGpxTrack, type GpxExportFile } from '../../domain/gpx'
import type { ProjectFile } from '../../domain/routeModel'
import type { useProjectFiles } from './useProjectFiles'

export function GpxExportDialog({ project, routeId, restoreFocus, saveFile, onNotice, onProblem, onClose }: {
  project: ProjectFile
  routeId?: string
  restoreFocus?: HTMLElement | null
  saveFile: ReturnType<typeof useProjectFiles>['saveGpxFile']
  onNotice: (message: string) => void
  onProblem: (message: string) => void
  onClose: () => void
}) {
  const routes = routeId ? project.routes.filter((route) => route.id === routeId) : project.routes
  const [selected, setSelected] = useState(() => new Set(routes.map(({ id }) => id)))
  const [mode, setMode] = useState<'combined' | 'separate'>('combined')
  const [includeUnassigned, setIncludeUnassigned] = useState(false)
  const [files, setFiles] = useState<GpxExportFile[]>([])
  const [done, setDone] = useState(0)
  const [downloaded, setDownloaded] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean }>()
  const submitRef = useRef<HTMLButtonElement>(null)
  const current = files[done]
  const unassignedCount = project.points.filter((point) => !point.routeIds.length).length
  const selection = routes.filter((route) => selected.has(route.id))
  const legacy = selection.filter(lacksOriginalGpxTrack)
  const summary = (count: number, downloads: number) => [
    count - downloads > 0 ? `${count - downloads} ${count - downloads === 1 ? 'GPX-Datei' : 'GPX-Dateien'} gespeichert.` : '',
    downloads ? `${downloads} ${downloads === 1 ? 'Download' : 'Downloads'} gestartet.` : '',
  ].filter(Boolean).join(' ')

  function close() {
    if (busy) return
    if (files.length) {
      onNotice(['GPX-Export abgebrochen.', summary(done, downloaded), `${files.length - done} nicht ausgegeben.`].filter(Boolean).join(' '))
    }
    onClose()
  }
  const { dialogRef, onKeyDown } = useModalFocus<HTMLElement>(close, {
    initialFocus: routeId ? '[type="submit"]' : 'input[type="checkbox"]',
    restoreFocus,
  })
  useLayoutEffect(() => {
    if (current && !busy) submitRef.current?.focus()
  }, [busy, current])

  async function saveNext() {
    if (busy || !selection.length) return
    let batch = files
    if (!batch.length) {
      try {
        batch = createGpxExport(project, selected, mode, includeUnassigned)
      } catch {
        const text = 'Die GPX-Dateien konnten nicht erstellt werden. Bitte die Tourdaten prüfen.'
        onProblem(text)
        setMessage({ text, error: true })
        return
      }
      setFiles(batch)
    }
    setBusy(true)
    setMessage(undefined)
    const result = await saveFile(batch[done])
    setBusy(false)
    if (result.status === 'error') {
      setMessage({ text: result.message, error: true })
    } else if (result.status === 'cancelled') {
      setMessage({ text: 'Dateiauswahl abgebrochen. Du kannst es erneut versuchen oder den Export beenden.', error: false })
    } else {
      const next = done + 1
      const downloads = downloaded + Number(result.status === 'download')
      if (next === batch.length) {
        onNotice(`GPX-Export abgeschlossen. ${summary(next, downloads)}`)
        onClose()
      } else {
        setDone(next)
        setDownloaded(downloads)
      }
    }
  }

  return (
    <>
      <div className="route-editor-backdrop" aria-hidden="true" />
      <section ref={dialogRef} className="route-creation-dialog gpx-export-dialog"
        role="dialog" aria-modal="true" aria-labelledby="gpx-export-title" tabIndex={-1} onKeyDown={onKeyDown}>
        <h2 id="gpx-export-title">GPX exportieren</h2>
        <form onSubmit={(event) => { event.preventDefault(); void saveNext() }}>
          {current ? (
            <div className="gpx-export-progress" role="status">
              <p>Datei {done + 1} von {files.length}: <strong>{current.filename}</strong></p>
              {done > 0 && <p>{summary(done, downloaded)}</p>}
            </div>
          ) : (
            <>
              {routeId ? <p>{routes[0]?.name}</p> : (
                <>
                  <fieldset className="route-creation-options gpx-export-tours">
                    <legend>Touren</legend>
                    {routes.map((route) => (
                      <label className="route-creation-option" key={route.id}>
                        <input type="checkbox" checked={selected.has(route.id)} onChange={(event) => {
                          const checked = event.currentTarget.checked
                          setSelected((previous) => {
                            const next = new Set(previous)
                            if (checked) next.add(route.id)
                            else next.delete(route.id)
                            return next
                          })
                        }} />
                        <span>{route.name}</span>
                      </label>
                    ))}
                  </fieldset>
                  <fieldset className="route-creation-options">
                    <legend>Dateien</legend>
                    <label className="route-creation-option">
                      <input type="radio" name="gpx-export-mode" checked={mode === 'combined'} onChange={() => setMode('combined')} />
                      Gemeinsame GPX-Datei
                    </label>
                    <label className="route-creation-option">
                      <input type="radio" name="gpx-export-mode" checked={mode === 'separate'} onChange={() => setMode('separate')} />
                      Eine GPX-Datei pro Tour
                    </label>
                  </fieldset>
                </>
              )}
              <label className="route-creation-option">
                <input type="checkbox" checked={includeUnassigned} disabled={!unassignedCount}
                  onChange={(event) => setIncludeUnassigned(event.currentTarget.checked)} />
                Alle unzugeordneten POIs exportieren ({unassignedCount})
              </label>
              {mode === 'separate' && <p>Du bestätigst jede Datei einzeln.</p>}
              {legacy.length > 0 && (
                <p className="gpx-export-warning" role="status">
                  Kein 1:1-Export für {legacy.map(({ name }) => `„${name}“`).join(', ')}. Das Projekt enthält nur die beim früheren Import gespeicherten Trackdaten.
                </p>
              )}
            </>
          )}
          {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
          <div className="route-editor-actions">
            <button type="button" className="route-editor-action cancel" disabled={busy} onClick={close}>
              {done ? 'Export beenden' : 'Abbrechen'}
            </button>
            <button ref={submitRef} type="submit" className="route-editor-action save" disabled={busy || !selection.length}>
              {busy ? 'Dateiausgabe läuft…' : current ? 'Datei ausgeben' : 'Exportieren'}
            </button>
          </div>
        </form>
      </section>
    </>
  )
}
