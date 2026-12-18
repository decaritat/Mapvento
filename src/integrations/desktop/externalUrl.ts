import { isTauri } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'

export async function openExternalUrlChecked(url: string) {
  if (isTauri()) return openUrl(url)

  // With noopener, window.open returns null even when the browser allowed the tab.
  const tab = window.open('about:blank', '_blank')
  if (!tab) throw new Error('Browser hat den neuen Tab blockiert.')
  try {
    tab.opener = null
    const policy = tab.document.createElement('meta')
    policy.name = 'referrer'
    policy.content = 'no-referrer'
    tab.document.head.append(policy)
    tab.location.replace(url)
  } catch (error) {
    tab.close()
    throw error
  }
}

export async function openExternalUrl(url: string) {
  if (isTauri()) {
    try {
      await openUrl(url)
      return
    } catch (error) {
      console.error('Link konnte nicht geöffnet werden', error)
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}
