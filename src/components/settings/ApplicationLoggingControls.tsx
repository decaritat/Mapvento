import { useEffect, useState } from 'react'
import {
  deleteApplicationLogs,
  exportApplicationLogs,
  getApplicationLogInfo,
  recordApplicationIssue,
} from '../../integrations/desktop/applicationLogging'

export function ApplicationLoggingControls({ desktop, onError }: {
  desktop: boolean
  onError: (message: string) => void
}) {
  const [directory, setDirectory] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!desktop) return
    let active = true
    void getApplicationLogInfo()
      .then((info) => {
        if (active) setDirectory(info.directory)
        if (active && info.error) {
          setError(info.error)
          recordApplicationIssue(info.error, 'application-logging')
          onError(`Mapvento-Logging: ${info.error}`)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          const message = `Speicherort konnte nicht ermittelt werden: ${String(error)}`
          setError(message)
          recordApplicationIssue(message, 'application-logging')
          onError(`Mapvento-Logging: ${message}`)
        }
      })
    return () => { active = false }
  }, [desktop, onError])

  async function exportLogs() {
    try {
      setError('')
      const saved = await exportApplicationLogs()
      setStatus(saved ? 'Logkopie gespeichert.' : 'Speichern abgebrochen.')
    } catch (error) {
      const message = `Logkopie konnte nicht gespeichert werden: ${String(error)}`
      setError(message)
      recordApplicationIssue(message, 'application-logging')
      onError(`Mapvento-Logging: ${message}`)
    }
  }

  async function deleteLogs() {
    if (!window.confirm('Alle Mapvento-Logdateien löschen? Aktive Instanzen protokollieren anschließend in einem neuen Abschnitt weiter.')) return
    try {
      setError('')
      await deleteApplicationLogs()
      setStatus('Logdateien gelöscht.')
    } catch (error) {
      const message = `Logdateien konnten nicht gelöscht werden: ${String(error)}`
      setError(message)
      recordApplicationIssue(message, 'application-logging')
      onError(`Mapvento-Logging: ${message}`)
    }
  }

  if (!desktop) {
    return <p>Fehler und relevante Warnungen werden bei Aktivierung in der Entwicklerkonsole protokolliert. Es wird keine Logdatei angelegt.</p>
  }

  return (
    <div className="application-logging-controls">
      <p>Logdateien werden automatisch gespeichert. Fehlerdetails können trotz Bereinigung sensible Informationen enthalten; prüfe sie vor einer Weitergabe.</p>
      <p>Speicherort: <code>{directory || 'Wird ermittelt …'}</code></p>
      <div className="cache-actions">
        <button className="action-button" type="button" onClick={() => void exportLogs()}>Logdateien exportieren</button>
        <button className="action-button" type="button" onClick={() => void deleteLogs()}>Logdateien löschen</button>
      </div>
      {status && <p role="status">{status}</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}
    </div>
  )
}
