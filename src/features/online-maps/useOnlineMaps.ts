import { useRef, useState } from 'react'
import type { Coordinate } from '../../domain/routeModel'
import { recordApplicationIssue } from '../../integrations/desktop/applicationLogging'
import { openExternalUrlChecked } from '../../integrations/desktop/externalUrl'

export const onlineMaps = [
  {
    name: 'OpenStreetMap',
    url: ([lon, lat]: Coordinate, zoom: number) =>
      `https://www.openstreetmap.org/#map=${zoom}/${lat}/${lon}`,
  },
  {
    name: 'Google Maps',
    url: ([lon, lat]: Coordinate, zoom: number) =>
      `https://www.google.com/maps/@?api=1&map_action=map&center=${lat}%2C${lon}&zoom=${zoom}`,
  },
]

export type OnlineMap = typeof onlineMaps[number]

export function useOnlineMaps() {
  const [failure, setFailure] = useState<{ message: string; url: string } | null>(null)
  const request = useRef(0)

  async function openOnlineMap(provider: OnlineMap, coordinate: Coordinate, zoom: number) {
    const id = ++request.current
    const url = provider.url(coordinate, zoom)
    setFailure(null)
    try {
      await openExternalUrlChecked(url)
    } catch {
      // The native opener error can contain the full URL and private coordinates.
      const message = `${provider.name} konnte nicht im Browser geöffnet werden.`
      recordApplicationIssue(message, 'online-maps')
      if (id === request.current) setFailure({ message, url })
    }
  }

  function dismissFailure() {
    request.current++
    setFailure(null)
  }

  return { openOnlineMap, failure, dismissFailure }
}
