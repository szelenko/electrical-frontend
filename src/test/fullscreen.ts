import { vi } from 'vitest'

/** A fake Fullscreen API on `document` (jsdom has none); `restore()` removes it again. */
export function fakeFullscreen(opts: { enabled?: boolean } = {}) {
  let current: Element | null = null
  const set = (el: Element | null) => {
    current = el
    document.dispatchEvent(new Event('fullscreenchange'))
  }
  const define = (name: string, value: unknown) =>
    Object.defineProperty(document, name, { value, configurable: true, writable: true })

  const request = vi.fn(async () => set(document.documentElement))
  const exit = vi.fn(async () => set(null))
  Object.defineProperty(document, 'fullscreenElement', { get: () => current, configurable: true })
  define('fullscreenEnabled', opts.enabled ?? true)
  define('exitFullscreen', exit)
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    value: request,
    configurable: true,
    writable: true,
  })

  return {
    request,
    exit,
    /** The browser leaves fullscreen on its own (Esc, F11). */
    externalExit: () => set(null),
    externalEnter: () => set(document.documentElement),
    restore() {
      current = null
      for (const name of ['fullscreenElement', 'fullscreenEnabled', 'exitFullscreen']) {
        delete (document as unknown as Record<string, unknown>)[name]
      }
      delete (document.documentElement as unknown as Record<string, unknown>).requestFullscreen
    },
  }
}
