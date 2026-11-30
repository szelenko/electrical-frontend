import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { h } from 'vue'
import { panelsApi } from '@/api/panels'
import { localeNotSaved } from '@/composables/localeNotice'
import { openHelp } from '@/help'
import { i18n, t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { useEditorActionsStore, type EditorActions } from '@/stores/editorActions'
import { usePanelFileStore } from '@/stores/panelFile'
import { fullPanelJson, jsonResponse, ME, problem, routeFetch } from '@/test/http'
import {
  chooseFileItem,
  isDisabled,
  menuEl,
  mountMenuBar,
  openMenu,
  press,
  settle,
  signIn,
  unmountMenuBars,
} from '@/test/menu'
import { resetViewport, setViewport } from '@/test/viewport'

vi.mock('@/help', async (orig) => ({
  ...(await orig<typeof import('@/help')>()),
  openHelp: vi.fn(),
}))

const Stub = { render: () => h('div') }
const ROUTES = ['home:/', 'trash:/trash', 'account:/account', 'panel:/panels/:id', 'login:/login']

interface Setup {
  pinia: Pinia
  router: Router
  actions: ReturnType<typeof fakeActions>
}
function fakeActions() {
  return {
    save: vi.fn(async () => {}),
    saveAs: vi.fn(async () => {}),
    confirmLeave: vi.fn(async () => true),
    cancelLeave: vi.fn(),
  } satisfies EditorActions
}

async function setup(
  opts: {
    path?: string
    signedIn?: boolean
    editor?: boolean
    status?: 'anonymous' | 'unknown'
  } = {},
): Promise<Setup> {
  const { path = '/', signedIn = true, editor = false } = opts
  const pinia = createPinia()
  setActivePinia(pinia)
  if (signedIn) signIn(pinia)
  else useAuthStore().status = opts.status ?? 'anonymous'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ROUTES.map((r) => {
      const at = r.indexOf(':')
      return { name: r.slice(0, at), path: r.slice(at + 1), component: Stub }
    }),
  })
  await router.push(path)
  await router.isReady()
  mountMenuBar(pinia, router)
  const actions = fakeActions()
  if (editor) useEditorActionsStore().register(actions)
  await flushPromises()
  return { pinia, router, actions }
}

beforeEach(() => {
  vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1')
  localeNotSaved.value = false
  localStorage.clear()
})
afterEach(async () => {
  unmountMenuBars()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  i18n.global.locale.value = 'uk'
  localStorage.clear()
  await resetViewport()
})

const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

describe('app menu: wide screen', () => {
  beforeEach(async () => {
    await setViewport(1280)
  })

  it('shows File, Settings and Help when signed in, and no hamburger', async () => {
    await setup()
    expect(q('menu-file')).not.toBeNull()
    expect(q('menu-settings')).not.toBeNull()
    expect(q('menu-help')).not.toBeNull()
    expect(q('menu-compact')).toBeNull()
    expect(q('menu-file')!.textContent).toBe(t('menu.file'))
  })

  it('hides File when signed out (also while the session is unknown)', async () => {
    await setup({ signedIn: false })
    expect(q('menu-file')).toBeNull()
    expect(q('menu-settings')).not.toBeNull()
    expect(q('menu-help')).not.toBeNull()
  })

  it('hides File when the session is unknown', async () => {
    await setup({ signedIn: false, status: 'unknown' })
    expect(q('menu-file')).toBeNull()
  })

  it('home: lists My panels? no; Trash yes; no Save / Save as outside the editor', async () => {
    await setup({ path: '/' })
    await openMenu('file')
    expect(menuEl('menu-file-new')).not.toBeNull()
    expect(menuEl('menu-file-import')).not.toBeNull()
    expect(menuEl('menu-file-backup')).not.toBeNull()
    expect(menuEl('menu-file-panels')).toBeNull()
    expect(menuEl('menu-file-trash')).not.toBeNull()
    expect(menuEl('menu-file-save')).toBeNull()
    expect(menuEl('menu-file-save-as')).toBeNull()
  })

  it('trash: lists My panels, not Trash', async () => {
    await setup({ path: '/trash' })
    await openMenu('file')
    expect(menuEl('menu-file-panels')).not.toBeNull()
    expect(menuEl('menu-file-trash')).toBeNull()
  })

  it('account page: lists both My panels and Trash', async () => {
    await setup({ path: '/account' })
    await openMenu('file')
    expect(menuEl('menu-file-panels')).not.toBeNull()
    expect(menuEl('menu-file-trash')).not.toBeNull()
  })

  it('the Trash entry navigates to the trash', async () => {
    const { router } = await setup({ path: '/account' })
    await chooseFileItem('menu-file-trash')
    expect(router.currentRoute.value.name).toBe('trash')
  })

  it('the My panels entry navigates home', async () => {
    const { router } = await setup({ path: '/trash' })
    await chooseFileItem('menu-file-panels')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('editor: Save and Save as appear; both are disabled without an openable panel', async () => {
    await setup({ path: '/panels/p1', editor: true })
    await openMenu('file')
    expect(isDisabled(menuEl('menu-file-save'))).toBe(true)
    expect(isDisabled(menuEl('menu-file-save-as'))).toBe(true)
  })

  it('with a loaded panel Save as is enabled, and Save only once there are changes', async () => {
    const { pinia, actions } = await setup({ path: '/panels/p1', editor: true })
    const { usePanelEditorStore } = await import('@/stores/panelEditor')
    const { buildWorld, id } = await import('@/domain/__tests__/helpers')
    const { updateInputCable } = await import('@/domain/commands')
    const world = buildWorld()
    vi.spyOn(panelsApi, 'get').mockResolvedValue({
      id: 'p1',
      name: 'A',
      version: 1,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
      content: world,
      shortCircuits: [],
    })
    const editor = usePanelEditorStore(pinia)
    await editor.load('p1')
    await flushPromises()
    await openMenu('file')
    expect(isDisabled(menuEl('menu-file-save-as'))).toBe(false)
    expect(isDisabled(menuEl('menu-file-save'))).toBe(true)
    editor.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    await flushPromises()
    expect(isDisabled(menuEl('menu-file-save'))).toBe(false)
    await press(menuEl('menu-file-save'))
    expect(actions.save).toHaveBeenCalledTimes(1)
  })

  it('a trashed (read-only) panel cannot be saved as', async () => {
    const { pinia } = await setup({ path: '/panels/p1', editor: true })
    const { usePanelEditorStore } = await import('@/stores/panelEditor')
    const { buildWorld } = await import('@/domain/__tests__/helpers')
    vi.spyOn(panelsApi, 'get').mockResolvedValue({
      id: 'p1',
      name: 'A',
      version: 1,
      createdAt: '',
      updatedAt: '',
      deletedAt: '2026-01-01T00:00:00+00:00',
      content: buildWorld(),
      shortCircuits: [],
    })
    await usePanelEditorStore(pinia).load('p1')
    await flushPromises()
    await openMenu('file')
    expect(isDisabled(menuEl('menu-file-save-as'))).toBe(true)
  })

  it('shows the platform shortcut labels (Ctrl on non-mac)', async () => {
    await setup({ path: '/panels/p1', editor: true })
    await openMenu('file')
    expect(menuEl('menu-file-save')!.textContent).toContain('Ctrl+S')
    expect(menuEl('menu-file-save-as')!.textContent).toContain('Ctrl+Shift+S')
    expect(menuEl('menu-file-import')!.textContent).toContain('Ctrl+O')
    expect(menuEl('menu-file-save')!.getAttribute('aria-keyshortcuts')).toBe('Control+S')
  })

  it('Settings: language and appearance are present; Account only when signed in', async () => {
    await setup()
    await openMenu('settings')
    expect(menuEl('menu-settings-language')).not.toBeNull()
    expect(menuEl('menu-settings-appearance')).not.toBeNull()
    expect(menuEl('menu-settings-account')).not.toBeNull()
  })

  it('Settings signed out: no Account entry', async () => {
    await setup({ signedIn: false })
    await openMenu('settings')
    expect(menuEl('menu-settings-account')).toBeNull()
    expect(isDisabled(menuEl('menu-settings-language'))).toBeFalsy()
  })

  it('Settings is disabled while the session status is unknown', async () => {
    await setup({ signedIn: false, status: 'unknown' })
    await openMenu('settings')
    expect(isDisabled(menuEl('menu-settings-language'))).toBe(true)
    expect(isDisabled(menuEl('menu-settings-appearance'))).toBe(true)
  })

  it('Help: docs (F1), repository link and About', async () => {
    await setup({ signedIn: false })
    await openMenu('help')
    expect(menuEl('menu-help-repo')!.getAttribute('href')).toContain('github.com')
    expect(menuEl('menu-help-repo')!.getAttribute('rel')).toContain('noopener')
    await press(menuEl('menu-help-docs'))
    expect(openHelp).toHaveBeenCalledWith('uk')
  })

  it('Help > About opens the About dialog', async () => {
    await setup({ signedIn: false })
    await openMenu('help')
    await press(menuEl('menu-help-about'))
    expect(menuEl('about-dialog')).not.toBeNull()
  })
})

describe('app menu: narrow screen', () => {
  it('has a hamburger instead of the three buttons', async () => {
    await setup()
    expect(q('menu-compact')).not.toBeNull()
    expect(q('menu-file')).toBeNull()
    expect(q('menu-settings')).toBeNull()
  })

  it('the hamburger offers File, Settings and Help when signed in', async () => {
    await setup()
    await press(q('menu-compact'))
    expect(menuEl('menu-compact-file')).not.toBeNull()
    expect(menuEl('menu-compact-settings')).not.toBeNull()
    expect(menuEl('menu-compact-help')).not.toBeNull()
  })

  it('the hamburger has no File when signed out', async () => {
    await setup({ signedIn: false })
    await press(q('menu-compact'))
    expect(menuEl('menu-compact-file')).toBeNull()
    expect(menuEl('menu-compact-settings')).not.toBeNull()
    expect(menuEl('menu-compact-help')).not.toBeNull()
  })

  it('the File submenu works from the hamburger', async () => {
    await setup({ path: '/trash' })
    await openMenu('file')
    expect(menuEl('menu-file-new')).not.toBeNull()
    expect(menuEl('menu-file-panels')).not.toBeNull()
  })

  it('the hamburger carries an accessible label', async () => {
    await setup()
    expect(q('menu-compact')!.getAttribute('aria-label')).toBe(t('menu.compact'))
  })
})

describe('app menu: language', () => {
  beforeEach(async () => {
    await setViewport(1280)
  })
  async function chooseLanguage(l: 'uk' | 'en') {
    await openMenu('settings')
    await press(menuEl('menu-settings-language'))
    await press(menuEl(`menu-language-${l}`))
  }

  it('switches the language', async () => {
    await setup({ signedIn: false })
    await chooseLanguage('en')
    expect(i18n.global.locale.value).toBe('en')
    expect(localeNotSaved.value).toBe(false)
  })

  it.each(['uk', 'en'] as const)('marks the current language (%s)', async (current) => {
    i18n.global.locale.value = current
    await setup({ signedIn: false })
    await openMenu('settings')
    await press(menuEl('menu-settings-language'))
    await vi.waitFor(() => expect(menuEl('menu-language-en')).not.toBeNull())
    const other = current === 'uk' ? 'en' : 'uk'
    expect(menuEl(`menu-language-${current}`)!.getAttribute('aria-current')).toBe('true')
    expect(menuEl(`menu-language-${other}`)!.getAttribute('aria-current')).toBeNull()
  })

  it('signed in: saves to the profile; a failed save raises the not-saved notice', async () => {
    const f = routeFetch({ 'PUT /me/locale': () => problem(500, 'unknown') })
    await setup()
    await chooseLanguage('en')
    expect(f.count('PUT /me/locale')).toBe(1)
    expect(i18n.global.locale.value).toBe('en')
    expect(localeNotSaved.value).toBe(true)
  })

  it('signed in: a successful save leaves no notice', async () => {
    routeFetch({ 'PUT /me/locale': () => jsonResponse(200, { ...ME, locale: 'en' }) })
    await setup()
    await chooseLanguage('en')
    expect(localeNotSaved.value).toBe(false)
  })

  it('signing out drops a pending not-saved notice', async () => {
    routeFetch({ 'PUT /me/locale': () => problem(500, 'unknown') })
    const { pinia } = await setup()
    await chooseLanguage('en')
    expect(localeNotSaved.value).toBe(true)
    useAuthStore(pinia).status = 'anonymous'
    await flushPromises()
    expect(localeNotSaved.value).toBe(false)
  })
})

describe('app menu: New panel', () => {
  beforeEach(async () => {
    await setViewport(1280)
  })

  it('asks the editor for the leave confirmation BEFORE opening the dialog', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    const order: string[] = []
    actions.confirmLeave.mockImplementation(async () => {
      order.push(menuEl('new-panel-dialog') ? 'dialog-open' : 'asked')
      return true
    })
    await chooseFileItem('menu-file-new')
    expect(order).toEqual(['asked'])
    expect(menuEl('new-panel-dialog')).not.toBeNull()
  })

  it('does not open the dialog when the leave is declined', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    actions.confirmLeave.mockResolvedValue(false)
    await chooseFileItem('menu-file-new')
    expect(menuEl('new-panel-dialog')).toBeNull()
  })

  it('cancelling the dialog withdraws the leave approval', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    await chooseFileItem('menu-file-new')
    expect(actions.cancelLeave).not.toHaveBeenCalled()
    const cancel = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="new-panel-dialog"] button'),
    ].find((b) => b.textContent?.trim() === t('common.cancel'))
    await press(cancel!)
    expect(actions.cancelLeave).toHaveBeenCalledTimes(1)
  })

  it('outside the editor it just opens the dialog', async () => {
    await setup({ path: '/' })
    await chooseFileItem('menu-file-new')
    expect(menuEl('new-panel-dialog')).not.toBeNull()
  })

  it('creates the panel and opens it', async () => {
    const f = routeFetch({
      'POST /panels': () => jsonResponse(201, fullPanelJson({ id: 'n1', name: 'Новий' })),
    })
    const { router } = await setup({ path: '/' })
    await chooseFileItem('menu-file-new')
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="new-panel-dialog"] input',
    )!
    input.value = 'Новий'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    await press(document.querySelector('[data-testid="new-panel-dialog"] button[type="submit"]'))
    expect(f.count('POST /panels')).toBe(1)
    expect(router.currentRoute.value.fullPath).toBe('/panels/n1')
  })

  it('shows a name conflict in the dialog and stays', async () => {
    routeFetch({ 'POST /panels': () => problem(409, 'panel_name_conflict') })
    const { router } = await setup({ path: '/' })
    await chooseFileItem('menu-file-new')
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="new-panel-dialog"] input',
    )!
    input.value = 'Є'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await press(document.querySelector('[data-testid="new-panel-dialog"] button[type="submit"]'))
    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(document.querySelector('[data-testid="new-panel-dialog"]')!.textContent).toContain(
      t('errors.api.panel_name_conflict'),
    )
  })

  it('is disabled while a file operation runs', async () => {
    const { pinia } = await setup({ path: '/' })
    usePanelFileStore(pinia).exportingAll = true
    await flushPromises()
    await openMenu('file')
    expect(isDisabled(menuEl('menu-file-new'))).toBe(true)
    expect(isDisabled(menuEl('menu-file-import'))).toBe(true)
    await press(menuEl('menu-file-new'))
    expect(menuEl('new-panel-dialog')).toBeNull()
  })
})

describe('app menu: import, restore, export all', () => {
  beforeEach(async () => {
    await setViewport(1280)
  })
  const input = (id: 'import-input' | 'restore-input') => q(id) as HTMLInputElement

  function spyClick(id: 'import-input' | 'restore-input') {
    return vi.spyOn(input(id), 'click').mockImplementation(() => {})
  }
  function pick(id: 'import-input' | 'restore-input', files: File[]) {
    const el = input(id)
    Object.defineProperty(el, 'files', { value: files, configurable: true })
    Object.defineProperty(el, 'value', { set: () => {}, get: () => '', configurable: true })
    el.dispatchEvent(new Event('change'))
    return settle()
  }
  const json = () => new File(['{}'], 'a.json', { type: 'application/json' })

  it.each([
    ['menu-file-import', 'import-input'],
    ['menu-file-restore', 'restore-input'],
  ] as const)('%s asks the leave question first, then opens the file picker', async (item, id) => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    const click = spyClick(id)
    let clickedBeforeAnswer = true
    actions.confirmLeave.mockImplementation(async () => {
      clickedBeforeAnswer = click.mock.calls.length > 0
      return true
    })
    if (item === 'menu-file-restore') {
      await openMenu('file')
      await press(menuEl('menu-file-backup'))
      await press(menuEl(item))
    } else {
      await chooseFileItem(item)
    }
    expect(clickedBeforeAnswer).toBe(false)
    expect(actions.confirmLeave).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('does not open the picker when the leave is declined', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    actions.confirmLeave.mockResolvedValue(false)
    const click = spyClick('import-input')
    await chooseFileItem('menu-file-import')
    expect(click).not.toHaveBeenCalled()
  })

  it('outside the editor the picker opens at once', async () => {
    await setup({ path: '/' })
    const click = spyClick('import-input')
    await chooseFileItem('menu-file-import')
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('a cancelled file dialog withdraws the leave approval', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    input('import-input').dispatchEvent(new Event('cancel'))
    expect(actions.cancelLeave).toHaveBeenCalledTimes(1)
  })

  it('choosing no file withdraws the approval and imports nothing', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    const f = routeFetch({})
    await pick('import-input', [])
    expect(actions.cancelLeave).toHaveBeenCalled()
    expect(f.calls).toHaveLength(0)
  })

  it('imports the file: goes home first, then uploads with the UI language', async () => {
    const f = routeFetch({
      'POST /panels/import': () => jsonResponse(201, fullPanelJson({ id: 'n', name: 'Імп' })),
    })
    const { router } = await setup({ path: '/account' })
    await pick('import-input', [json()])
    expect(router.currentRoute.value.name).toBe('home')
    expect(f.count('POST /panels/import')).toBe(1)
    const headers = f.calls[0]!.init.headers as Record<string, string>
    expect(headers['Accept-Language']).toBe('uk')
  })

  it('withdraws the approval when the navigation home is blocked', async () => {
    const f = routeFetch({})
    const { router, actions } = await setup({ path: '/account', editor: true })
    router.beforeEach((to) => (to.name === 'home' ? false : true))
    await pick('import-input', [json()])
    expect(actions.cancelLeave).toHaveBeenCalled()
    expect(f.calls).toHaveLength(0)
    expect(router.currentRoute.value.name).toBe('account')
  })

  it('ignores a chosen file while another operation runs', async () => {
    const f = routeFetch({})
    const { pinia } = await setup({ path: '/' })
    usePanelFileStore(pinia).exportingAll = true
    await pick('import-input', [json()])
    expect(f.calls).toHaveLength(0)
  })

  it('Export all goes home first and downloads the archive', async () => {
    const spy = vi.spyOn(panelsApi, 'exportAll').mockRejectedValue(new Error('x'))
    const { router } = await setup({ path: '/trash' })
    await openMenu('file')
    await press(menuEl('menu-file-backup'))
    await press(menuEl('menu-file-export-all'))
    expect(router.currentRoute.value.name).toBe('home')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('Export all stays put and does not export when the navigation is blocked', async () => {
    const spy = vi.spyOn(panelsApi, 'exportAll')
    const { router } = await setup({ path: '/trash' })
    router.beforeEach((to) => (to.name === 'home' ? false : true))
    await openMenu('file')
    await press(menuEl('menu-file-backup'))
    await press(menuEl('menu-file-export-all'))
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('app menu: keyboard shortcuts', () => {
  beforeEach(async () => {
    await setViewport(1280)
  })
  function key(init: KeyboardEventInit) {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    window.dispatchEvent(e)
    return e
  }

  it('Ctrl+S saves in the editor and blocks the browser', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    const e = key({ code: 'KeyS', key: 's', ctrlKey: true })
    expect(e.defaultPrevented).toBe(true)
    expect(actions.save).toHaveBeenCalledTimes(1)
    expect(actions.saveAs).not.toHaveBeenCalled()
  })

  it('Cmd+S works too', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    key({ code: 'KeyS', key: 's', metaKey: true })
    expect(actions.save).toHaveBeenCalledTimes(1)
  })

  it('Ctrl+Shift+S opens Save as', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    key({ code: 'KeyS', key: 'S', ctrlKey: true, shiftKey: true })
    expect(actions.saveAs).toHaveBeenCalledTimes(1)
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('works on a Cyrillic layout (the key is "і", the code is KeyS)', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    key({ code: 'KeyS', key: 'і', ctrlKey: true })
    expect(actions.save).toHaveBeenCalledTimes(1)
  })

  it('works on an AZERTY layout (the key is "s" on another physical key)', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    key({ code: 'KeyW', key: 's', ctrlKey: true })
    expect(actions.save).toHaveBeenCalledTimes(1)
  })

  it('a key repeat does not save again but still blocks the browser', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    const e = key({ code: 'KeyS', key: 's', ctrlKey: true, repeat: true })
    expect(e.defaultPrevented).toBe(true)
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('outside the editor Ctrl+S is left to the browser', async () => {
    const { actions } = await setup({ path: '/' })
    const e = key({ code: 'KeyS', key: 's', ctrlKey: true })
    expect(e.defaultPrevented).toBe(false)
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('signed out: no shortcut does anything', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true, signedIn: false })
    const s = key({ code: 'KeyS', key: 's', ctrlKey: true })
    const o = key({ code: 'KeyO', key: 'o', ctrlKey: true })
    expect(s.defaultPrevented).toBe(false)
    expect(o.defaultPrevented).toBe(false)
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('S without Ctrl, or with Alt, does nothing', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    key({ code: 'KeyS', key: 's' })
    key({ code: 'KeyS', key: 's', ctrlKey: true, altKey: true })
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('is ignored while a dialog is open', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    await chooseFileItem('menu-file-new')
    expect(menuEl('new-panel-dialog')).not.toBeNull()
    const e = key({ code: 'KeyS', key: 's', ctrlKey: true })
    expect(e.defaultPrevented).toBe(true)
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('is ignored while a save is in flight', async () => {
    const { pinia, actions } = await setup({ path: '/panels/p1', editor: true })
    const { usePanelEditorStore } = await import('@/stores/panelEditor')
    usePanelEditorStore(pinia).saving = true
    key({ code: 'KeyS', key: 's', ctrlKey: true })
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('Ctrl+O opens the import picker (also outside the editor) after the leave question', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    const click = vi
      .spyOn(q('import-input') as HTMLInputElement, 'click')
      .mockImplementation(() => {})
    const e = key({ code: 'KeyO', key: 'o', ctrlKey: true })
    await flushPromises()
    expect(e.defaultPrevented).toBe(true)
    expect(actions.confirmLeave).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('Ctrl+O on a Cyrillic layout works; Ctrl+Shift+O does nothing', async () => {
    await setup({ path: '/' })
    const click = vi
      .spyOn(q('import-input') as HTMLInputElement, 'click')
      .mockImplementation(() => {})
    key({ code: 'KeyO', key: 'щ', ctrlKey: true, shiftKey: true })
    await flushPromises()
    expect(click).not.toHaveBeenCalled()
    key({ code: 'KeyO', key: 'щ', ctrlKey: true })
    await flushPromises()
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('Ctrl+O is ignored while a file operation runs', async () => {
    const { pinia } = await setup({ path: '/' })
    usePanelFileStore(pinia).importing = true
    const click = vi
      .spyOn(q('import-input') as HTMLInputElement, 'click')
      .mockImplementation(() => {})
    key({ code: 'KeyO', key: 'o', ctrlKey: true })
    await flushPromises()
    expect(click).not.toHaveBeenCalled()
  })

  it('stops listening after the bar is unmounted', async () => {
    const { actions } = await setup({ path: '/panels/p1', editor: true })
    unmountMenuBars()
    key({ code: 'KeyS', key: 's', ctrlKey: true })
    expect(actions.save).not.toHaveBeenCalled()
  })
})
