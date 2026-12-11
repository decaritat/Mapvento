import { describe, expect, it, vi } from 'vitest'
import {
  configureApplicationLogging,
  sanitizeLogMessage,
} from '../src/integrations/desktop/applicationLogging'

describe('application log sanitization', () => {
  it('redacts credentials, URL parameters, local paths and coordinates', () => {
    expect(sanitizeLogMessage(
      'password=hunter2 https://example.test/route?token=private 51.1234, 10.9876 C:\\Users\\Alice\\route.mapvento',
    )).toBe('password=[redacted] https://example.test/route?[redacted] [coordinates] [local-path]')
  })

  it('keeps log records to one bounded physical line', () => {
    const value = sanitizeLogMessage(`first\n${'x'.repeat(10_001)}`)
    expect(value).not.toContain('\n')
    expect(value.endsWith('[gekürzt]')).toBe(true)
  })

  it('writes a timestamped startup record to the browser console only when enabled', async () => {
    const output = vi.spyOn(console, 'info').mockImplementation(() => {})
    await configureApplicationLogging(false)
    expect(output).not.toHaveBeenCalled()
    await configureApplicationLogging(true)
    expect(output).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d\d-\d\dT.* \[STARTUP\].*Mapvento:/))
    await configureApplicationLogging(true)
    expect(output).toHaveBeenCalledTimes(1)
    await configureApplicationLogging(false)
    await configureApplicationLogging(true)
    expect(output).toHaveBeenCalledTimes(2)
    await configureApplicationLogging(false)
  })
})
