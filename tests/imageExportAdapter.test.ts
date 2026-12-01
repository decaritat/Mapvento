import { describe, expect, it } from 'vitest'
import { uniqueExportName } from '../src/features/image-export/imageExportAdapter'

describe('image export filenames', () => {
  it('adds numbered suffixes before the extension', () => {
    expect(uniqueExportName('Route_20261127.png', 2)).toBe('Route_20261127_2.png')
    expect(uniqueExportName('Route_Stats.jpg', 3)).toBe('Route_Stats_3.jpg')
  })
})
