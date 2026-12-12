import { recordApplicationIssue } from '../../integrations/desktop/applicationLogging'

export type ExportKind = 'gpx' | 'image'
export type ExportContext = {
  directory: string | null
  projectPath: string | null
  remember: (directory: string) => void
}
type ExportDirectories = Partial<Record<ExportKind, string>>
type HistoryData = {
  projectDirectory: string | null
  importDirectory: string | null
  projects: Record<string, ExportDirectories>
}

const HISTORY_KEY = 'mapvento-desktop-dialog-history'

function emptyHistory(): HistoryData {
  return { projectDirectory: null, importDirectory: null, projects: Object.create(null) }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionalDirectory(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && value.length > 0)
}

function parseHistory(text: string): HistoryData {
  const parsed: unknown = JSON.parse(text)
  if (!isRecord(parsed) || !optionalDirectory(parsed.projectDirectory) ||
      !optionalDirectory(parsed.importDirectory) || !isRecord(parsed.projects)) {
    throw new Error('Invalid dialog history')
  }
  const history = emptyHistory()
  history.projectDirectory = parsed.projectDirectory
  history.importDirectory = parsed.importDirectory
  for (const [path, entry] of Object.entries(parsed.projects)) {
    if (!path || !isRecord(entry) ||
        (entry.gpx !== undefined && (typeof entry.gpx !== 'string' || !entry.gpx)) ||
        (entry.image !== undefined && (typeof entry.image !== 'string' || !entry.image))) {
      throw new Error('Invalid project dialog history')
    }
    history.projects[path] = {
      ...(typeof entry.gpx === 'string' ? { gpx: entry.gpx } : {}),
      ...(typeof entry.image === 'string' ? { image: entry.image } : {}),
    }
  }
  return history
}

export class DialogHistory {
  private data: HistoryData | null = null
  private unsaved: ExportDirectories = {}
  private readonly reportProblem: (message: string) => void

  constructor(reportProblem: (message: string) => void) {
    this.reportProblem = reportProblem
  }

  private getData(): HistoryData {
    if (this.data) return this.data
    try {
      const saved = localStorage.getItem(HISTORY_KEY)
      this.data = saved ? parseHistory(saved) : emptyHistory()
    } catch (error) {
      this.warn('Gespeicherte Dateiordner konnten nicht gelesen werden.', error)
      this.data = emptyHistory()
    }
    return this.data
  }

  private warn(message: string, error: unknown) {
    recordApplicationIssue(`${message} ${String(error)}`, 'file-dialogs', 'WARN')
    this.reportProblem(`${message} Bitte den lokalen Speicher prüfen.`)
  }

  private persist() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(this.getData()))
    } catch (error) {
      this.warn('Dateiordner konnten nicht dauerhaft gespeichert werden.', error)
    }
  }

  projectDirectory() { return this.getData().projectDirectory }
  importDirectory() { return this.getData().importDirectory }

  rememberProject(directory: string) {
    this.getData().projectDirectory = directory
    this.persist()
  }

  rememberImport(directory: string) {
    this.getData().importDirectory = directory
    this.persist()
  }

  exportDirectory(kind: ExportKind, projectPath: string | null) {
    return (projectPath ? this.getData().projects[projectPath] : this.unsaved)?.[kind] ?? null
  }

  rememberExport(kind: ExportKind, projectPath: string | null, directory: string) {
    if (!projectPath) {
      this.unsaved[kind] = directory
      return
    }
    const data = this.getData()
    data.projects[projectPath] = { ...data.projects[projectPath], [kind]: directory }
    this.persist()
  }

  savedProject(oldPath: string | null, newPath: string, directory: string) {
    const data = this.getData()
    if (oldPath !== newPath) {
      data.projects[newPath] = { ...(oldPath ? data.projects[oldPath] : this.unsaved) }
    }
    this.unsaved = {}
    data.projectDirectory = directory
    this.persist()
  }

  resetUnsaved() { this.unsaved = {} }
}
