import { invoke, isTauri } from '@tauri-apps/api/core'
import { version as packageVersion } from '../../../package.json'
import { formatAppVersion } from './appVersion'

type StartupMetadata = {
  operatingSystem: string
  runtime: string
  buildType: string
  appVersion: string
}

type LogCategory = 'ERROR' | 'WARN' | 'STARTUP'
type LoggingErrorHandler = (message: string) => void
type ConsoleMethod = (...args: unknown[]) => void

const MAX_LINE_CHARS = 10_000
let enabled = false
let errorHandler: LoggingErrorHandler = () => {}
let originalConsoleError: ConsoleMethod | null = null
let originalConsoleWarn: ConsoleMethod | null = null
let originalConsoleInfo: ConsoleMethod | null = null
let configurationId = 0
let captureInstalled = false

function safeString(value: unknown): string {
  if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null) return String(value)
  const error = value as { name?: unknown; message?: unknown; stack?: unknown; code?: unknown; status?: unknown }
  const details = [error.name, error.message, error.code, error.status]
    .filter((item) => typeof item === 'string' || typeof item === 'number')
    .map(String)
  if (typeof error.stack === 'string') details.push(error.stack)
  return details.length ? details.join(' ') : '[Objektdetails ausgelassen]'
}

export function sanitizeLogMessage(input: string): string {
  let value = input.replace(/[\r\n\t]+/g, ' ')
  value = value.replace(/\b(password|passwd|token|authorization|api[_-]?key)\b\s*[=:]\s*[^,\s;]+/gi, '$1=[redacted]')
  value = value.replace(/https?:\/\/[^\s?]+\?[^\s]*/gi, (url) => `${url.slice(0, url.indexOf('?'))}?[redacted]`)
  value = value.replace(/\b[A-Za-z]:\\(?:Users|Documents and Settings)\\[^\s]+/gi, '[local-path]')
  value = value.replace(/\/(?:home|Users)\/[^/\s]+(?:\/[^\s]*)?/g, '[local-path]')
  value = value.replace(/\b-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+\b/g, '[coordinates]')
  if (value.length > MAX_LINE_CHARS) value = `${value.slice(0, MAX_LINE_CHARS)}… [gekürzt]`
  return value
}

function formatLine(category: LogCategory, message: string, module?: string): string {
  return `${new Date().toISOString()} [${category}]${module ? ` [${sanitizeLogMessage(module)}]` : ''} ${sanitizeLogMessage(message)}`
}

function emit(category: LogCategory, message: string, module?: string, echo = true) {
  if (!enabled) return
  const line = formatLine(category, message, module)
  if (isTauri()) {
    void invoke('write_application_log', { category, module: module ?? null, message: sanitizeLogMessage(message) })
      .catch((error: unknown) => errorHandler(`Mapvento-Logging konnte nicht schreiben: ${safeString(error)}`))
  } else if (echo) {
    const method = category === 'ERROR' ? originalConsoleError : category === 'WARN' ? originalConsoleWarn : originalConsoleInfo
    method?.call(console, line)
  }
}

function installCapture() {
  if (captureInstalled) return
  captureInstalled = true
  if (!originalConsoleError) {
    originalConsoleError = console.error.bind(console)
    console.error = (...args: unknown[]) => {
      if (enabled) emit('ERROR', args.map(safeString).join(' '), 'console')
      else originalConsoleError?.(...args)
    }
  }
  if (!originalConsoleWarn) {
    originalConsoleWarn = console.warn.bind(console)
    console.warn = (...args: unknown[]) => {
      if (enabled) emit('WARN', args.map(safeString).join(' '), 'console')
      else originalConsoleWarn?.(...args)
    }
  }
  if (!originalConsoleInfo) originalConsoleInfo = console.info.bind(console)
  window.addEventListener('error', (event) => {
    emit('ERROR', event.error ? safeString(event.error) : event.message, 'window')
  })
  window.addEventListener('unhandledrejection', (event) => {
    emit('ERROR', safeString(event.reason), 'unhandledrejection')
  })
}

export function setApplicationLoggingErrorHandler(handler: LoggingErrorHandler) {
  errorHandler = handler
}

export function createStartupMetadata(): StartupMetadata {
  const userAgent = navigator.userAgent
  const windowsVersion = userAgent.match(/Windows NT ([\d.]+)/)?.[1]
  const macVersion = userAgent.match(/Mac OS X ([\d_]+)/)?.[1]?.replaceAll('_', '.')
  const operatingSystem = windowsVersion
    ? `Windows ${windowsVersion === '10.0' ? '10/11' : `NT ${windowsVersion}`} (genaue Version unbekannt)`
    : macVersion
      ? `macOS ${macVersion}`
      : /Android ([\d.]+)/.exec(userAgent)?.[0]
        || /iPhone OS ([\d_]+)/.exec(userAgent)?.[0]?.replaceAll('_', '.')
        || (/Win/i.test(navigator.platform) ? 'Windows (Version unbekannt)'
          : /Mac/i.test(navigator.platform) ? 'macOS (Version unbekannt)'
            : userAgent.includes('Linux') || /Linux/i.test(navigator.platform) ? 'Linux (Version unbekannt)' : 'unbekannt')
  return {
    operatingSystem,
    runtime: isTauri() ? 'Tauri Desktop' : 'Browser',
    buildType: import.meta.env.DEV ? 'Entwicklung' : 'Release',
    appVersion: formatAppVersion(packageVersion, import.meta.env.VITE_APP_VERSION),
  }
}

export async function configureApplicationLogging(value: boolean): Promise<string | null> {
  const id = ++configurationId
  installCapture()
  const desktop = isTauri()
  if (!desktop && enabled === value) return null
  if (desktop) {
    const directory = await invoke<string | null>('configure_application_logging', {
      enabled: value,
      startup: createStartupMetadata(),
    })
    if (id !== configurationId) return directory
    enabled = value
    return directory
  }
  enabled = value
  if (enabled) {
    const metadata = createStartupMetadata()
    emit(
      'STARTUP',
      `Betriebssystem: ${metadata.operatingSystem}; Laufzeit: ${metadata.runtime}; Build: ${metadata.buildType}; Mapvento: ${metadata.appVersion}`,
    )
  }
  return null
}

export async function getApplicationLogInfo(): Promise<{ directory: string; error: string | null }> {
  const [directory, error] = await invoke<[string, string | null]>('get_application_log_info')
  return { directory, error }
}

export async function exportApplicationLogs(): Promise<boolean> {
  return invoke<boolean>('export_application_logs')
}

export async function deleteApplicationLogs(): Promise<void> {
  await invoke('delete_application_logs')
}

export async function takeApplicationLogError(): Promise<string | null> {
  return invoke<string | null>('take_application_log_error')
}

export function recordApplicationIssue(message: string, module = 'application', category: 'ERROR' | 'WARN' = 'ERROR') {
  emit(category, message, module)
}
