import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { unref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import AppearanceOptions from '@/components/AppearanceOptions.vue'
import { applyTheme, themeName } from '@/appTheme'
import { useAppTheme } from '@/composables/useAppTheme'
import { vuetify } from '@/plugins/vuetify'
import { useAuthStore } from '@/stores/auth'
import { jsonResponse, ME, routeFetch } from '@/test/http'
import { mountWithPlugins } from '@/test/mountWithPlugins'
import { THEME_STORAGE_KEY } from '@/theme'

const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid=${id}]`)
const pressed = (id: string) => q(id)?.getAttribute('aria-pressed')

function mountOptions(status: 'anonymous' | 'authenticated' = 'anonymous') {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().status = status
  return mountWithPlugins(AppearanceOptions, { pinia, attachTo: document.body }).wrapper
}

beforeEach(() => {
  vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1')
  localStorage.clear()
  setActivePinia(createPinia())
  applyTheme({ mode: 'light', palette: 'blue' })
  useAppTheme().notSaved.value = false
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  localStorage.clear()
})

describe('AppearanceOptions', () => {
  it('shows every mode and palette', () => {
    mountOptions()
    const ids = [
      'mode-light',
      'mode-dark',
      'mode-system',
      'palette-blue',
      'palette-green',
      'palette-orange',
      'palette-violet',
    ]
    expect(ids.filter((id) => q(id) === null)).toEqual([])
  })

  it('the mode toggle is a labelled group and every mode button exposes aria-pressed', () => {
    mountOptions()
    const group = document.querySelector('[aria-labelledby=appearance-mode-label]')!
    expect(group.getAttribute('role')).toBe('group')
    expect(document.getElementById('appearance-mode-label')!.textContent).toContain('Режим')
    expect(['light', 'dark', 'system'].map((m) => pressed(`mode-${m}`))).toEqual([
      'true',
      'false',
      'false',
    ])
    expect(group.contains(q('mode-dark'))).toBe(true)
  })

  it('marks the current palette as pressed', () => {
    mountOptions()
    expect(pressed('palette-blue')).toBe('true')
    expect(pressed('palette-green')).toBe('false')
  })

  it('selecting a palette updates aria-pressed, the Vuetify theme and the stored choice', async () => {
    mountOptions()
    q('palette-green')!.click()
    await flushPromises()
    expect(pressed('palette-green')).toBe('true')
    expect(pressed('palette-blue')).toBe('false')
    expect(unref(vuetify.theme.name)).toBe('greenLight')
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY)!)).toEqual({
      mode: 'light',
      palette: 'green',
    })
  })

  it('selecting a mode switches the theme to dark and back', async () => {
    mountOptions()
    q('mode-dark')!.click()
    await flushPromises()
    expect(pressed('mode-dark')).toBe('true')
    expect(unref(vuetify.theme.name)).toBe('blueDark')
    q('mode-light')!.click()
    await flushPromises()
    expect(unref(vuetify.theme.name)).toBe('blueLight')
    expect(pressed('mode-dark')).toBe('false')
  })

  it('mode and palette combine', async () => {
    mountOptions()
    q('mode-dark')!.click()
    await flushPromises()
    q('palette-violet')!.click()
    await flushPromises()
    expect(themeName.value).toBe('violetDark')
  })

  it('signed out: no request and no notice', async () => {
    const f = routeFetch({})
    mountOptions()
    q('mode-dark')!.click()
    await flushPromises()
    expect(f.calls).toHaveLength(0)
    expect(useAppTheme().notSaved.value).toBe(false)
  })

  it('signed in: the choice is sent to the profile', async () => {
    const f = routeFetch({ 'PUT /me/theme': () => jsonResponse(200, ME) })
    mountOptions('authenticated')
    q('palette-orange')!.click()
    await flushPromises()
    expect(f.count('PUT /me/theme')).toBe(1)
    expect(useAppTheme().notSaved.value).toBe(false)
  })

  it('a failed save raises the not-saved flag and the theme stays changed', async () => {
    routeFetch({ 'PUT /me/theme': () => jsonResponse(500, { type: 'unknown' }) })
    mountOptions('authenticated')
    q('mode-dark')!.click()
    await flushPromises()
    expect(unref(vuetify.theme.name)).toBe('blueDark')
    expect(useAppTheme().notSaved.value).toBe(true)
  })

  it('signing out clears the notice of a failed save', async () => {
    routeFetch({ 'PUT /me/theme': () => jsonResponse(500, { type: 'unknown' }) })
    mountOptions('authenticated')
    q('mode-dark')!.click()
    await flushPromises()
    expect(useAppTheme().notSaved.value).toBe(true)
    useAuthStore().status = 'anonymous'
    await flushPromises()
    expect(useAppTheme().notSaved.value).toBe(false)
  })
})
