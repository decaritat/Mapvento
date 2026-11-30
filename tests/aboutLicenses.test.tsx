import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import AboutDialog from '../src/components/about/AboutDialog'

vi.mock('../src/generated/third-party.json', () => ({
  default: {
    rustIncluded: true,
    components: [
      { ecosystem: 'rust', name: 'example', version: '1', license: 'MIT', repository: '', textId: 'first' },
      { ecosystem: 'rust', name: 'example', version: '1', license: 'MIT', repository: '', textId: 'second' },
      { ecosystem: 'rust', name: 'example', version: '1', license: 'Apache-2.0', repository: '', textId: 'first' },
    ],
    texts: { first: 'First license text', second: 'Second license text' },
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('opens each distinct license text independently', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const errors = vi.spyOn(console, 'error')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<AboutDialog onClose={() => {}} />))
    await act(async () => {
      await import('../src/generated/third-party.json')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.about-component-toggle'))
    expect(buttons).toHaveLength(3)
    expect(errors).not.toHaveBeenCalled()
    await act(async () => buttons[0].click())
    expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false'])
    expect(document.querySelector('.about-license-text')?.textContent).toBe('First license text')
    await act(async () => buttons[1].click())
    expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false'])
    expect(document.querySelector('.about-license-text')?.textContent).toBe('Second license text')
    await act(async () => buttons[2].click())
    expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'true'])
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
