import { vi } from 'vitest'
import { vuetify } from '@/plugins/vuetify'

const originalMatchMedia = window.matchMedia

/**
 * Vuetify's breakpoints read `matchMedia('(min-width: Npx)')`, which the test setup stubs to "no
 * match" (always `xs`). Fakes a viewport of `width` px and waits until the display state follows;
 * `resetViewport()` restores the stub.
 */
export async function setViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query)
    return {
      matches: min ? width >= Number(min[1]) : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList
  }) as typeof window.matchMedia
  window.innerWidth = width
  window.dispatchEvent(new Event('resize'))
  await vi.waitFor(() => {
    if (vuetify.display.width.value !== width) throw new Error('viewport not applied')
  })
  // the name is recomputed on the same resize; give the reactive state one more turn
  await vi.waitFor(() => {
    const xs = width < 600
    if (vuetify.display.xs.value !== xs) throw new Error('breakpoint not applied')
  })
}

export async function resetViewport() {
  window.matchMedia = originalMatchMedia
  window.innerWidth = 1024
  window.dispatchEvent(new Event('resize'))
  await vi.waitFor(() => {
    if (vuetify.display.xs.value !== true) throw new Error('not reset')
  })
}
