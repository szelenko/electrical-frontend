import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { defineComponent, h, nextTick } from 'vue'
import { vuetify } from '@/plugins/vuetify'
import { panelsApi, type Panel } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { updateInputCable } from '@/domain/commands'
import { buildWorld, id } from '@/domain/__tests__/helpers'
import type { PanelContent } from '@/domain/panelContent'
import { stubLayout } from '@/editor/__tests__/harness'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { usePanelEditorStore } from '@/stores/panelEditor'
import {
  chooseFileItem,
  menuItem,
  mountMenuBar,
  openMenu,
  signIn,
  unmountMenuBars,
} from '@/test/menu'
import PanelView from '../PanelView.vue'

const world = buildWorld()
const Stub = defineComponent({ render: () => h('div', 'stub') })
const panelOf = (c: PanelContent = world, over: Partial<Panel> = {}): Panel => ({
  id: 'p1',
  name: 'Щит А',
  version: 3,
  createdAt: '2026-01-01T00:00:00+00:00',
  updatedAt: '2026-01-01T00:00:00+00:00',
  deletedAt: null,
  content: c,
  shortCircuits: [],
  ...over,
})
const deferred = <T>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

let get: MockInstance<typeof panelsApi.get>
let copy: MockInstance<typeof panelsApi.copy>
let save: MockInstance<typeof panelsApi.saveContent>
let confirm: MockInstance<(message?: string) => boolean>
const mounted: VueWrapper[] = []

beforeEach(() => {
  vi.restoreAllMocks()
  stubLayout()
  get = vi
    .spyOn(panelsApi, 'get')
    .mockImplementation(async (pid) =>
      panelOf(world, { id: pid, name: pid === 'p1' ? 'Щит А' : 'Копія' }),
    )
  copy = vi
    .spyOn(panelsApi, 'copy')
    .mockImplementation(async (_i, name, c) => panelOf(c, { id: 'n1', name, version: 1 }))
  save = vi
    .spyOn(panelsApi, 'saveContent')
    .mockImplementation(async (_i, v, c) => panelOf(c, { version: v + 1 }))
  confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => {
  unmountMenuBars()
  for (const w of mounted.splice(0)) w.unmount()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

async function mountPanel(content: PanelContent = world, over: Partial<Panel> = {}) {
  get.mockImplementation(async (pid) =>
    panelOf(pid === 'p1' ? content : world, {
      id: pid,
      name: pid === 'p1' ? 'Щит А' : 'Копія',
      ...(pid === 'p1' ? over : {}),
    }),
  )
  const pinia = createPinia()
  setActivePinia(pinia)
  signIn(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: Stub },
      { path: '/panels/:id', name: 'panel', component: PanelView, props: true },
      { path: '/trash', name: 'trash', component: Stub },
    ],
  })
  await router.push('/panels/p1')
  await router.isReady()
  const wrapper = mount(defineComponent({ render: () => h(RouterView) }), {
    global: { plugins: [pinia, router, vuetify] },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  mountMenuBar(pinia, router)
  await flushPromises()
  return { wrapper, router, pinia, editor: usePanelEditorStore(pinia), auth: useAuthStore(pinia) }
}
type M = Awaited<ReturnType<typeof mountPanel>>

/** The Save as overlay is open (a closed Vuetify overlay keeps its DOM). */
const dialogOpen = () =>
  dialog()?.closest('.v-overlay')?.classList.contains('v-overlay--active') ?? false
const dialog = () => document.querySelector<HTMLElement>('[data-testid="save-as-dialog"]')
const nameInput = () => dialog()!.querySelector('input')!
async function edit(m: M, v = 400) {
  m.editor.apply(updateInputCable(id(1), { voltage: v }), 'editor.history.changeVoltage')
  await nextTick()
}
async function openSaveAs() {
  await chooseFileItem('menu-file-save-as')
  await flushPromises()
}
async function submit(name: string) {
  const input = nameInput()
  input.value = name
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
  dialog()!
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { cancelable: true }))
  await flushPromises()
  await new Promise((r) => setTimeout(r, 0))
  await flushPromises()
}
const text = (m: M) => m.wrapper.text()
const invalidWorld = () => {
  const bad = structuredClone(world)
  bad.inputCables[0]!.voltage = 0
  return bad
}

describe('Save as: opening', () => {
  it('opens a dialog with "<name> (копія)" prefilled, also for a clean panel', async () => {
    await mountPanel()
    await openSaveAs()
    expect(dialog()).not.toBeNull()
    expect(dialogOpen()).toBe(true)
    expect(nameInput().value).toBe(t('panels.saveAs.defaultName', { name: 'Щит А' }))
    expect(copy).not.toHaveBeenCalled()
  })

  it('shortens a long base name so the proposed name fits the name limit', async () => {
    const m = await mountPanel()
    m.editor.noteRenamed('p1', 'я'.repeat(100), 3)
    await nextTick()
    await openSaveAs()
    expect([...nameInput().value]).toHaveLength(100)
    expect(nameInput().value.endsWith(t('panels.saveAs.defaultName', { name: '' }))).toBe(true)
  })

  it('invalid content: no dialog, the violations are shown like a failed save, nothing is sent', async () => {
    const m = await mountPanel(invalidWorld())
    await edit(m, 0)
    await openSaveAs()
    expect(dialog()).toBeNull()
    expect(text(m)).toContain('Елементи з помилками підсвічено на схемі.')
    expect(copy).not.toHaveBeenCalled()
  })

  it('a trashed panel has no Save as', async () => {
    await mountPanel(world, { deletedAt: '2026-02-01T00:00:00+00:00' })
    await openMenu('file')
    expect(menuItem('menu-file-save-as').attributes('disabled')).toBeDefined()
  })

  it('Cancel closes the dialog without a request', async () => {
    await mountPanel()
    await openSaveAs()
    const cancel = [...dialog()!.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === t('common.cancel'),
    )!
    cancel.click()
    await flushPromises()
    expect(dialogOpen()).toBe(false)
    expect(copy).not.toHaveBeenCalled()
  })
})

describe('Save as: success', () => {
  it('sends the edited content as a new panel and opens the copy without a leave prompt', async () => {
    const m = await mountPanel()
    await edit(m)
    const sent = m.editor.content
    await openSaveAs()
    await submit('Копія 2')
    expect(copy).toHaveBeenCalledWith('p1', 'Копія 2', sent)
    expect(confirm).not.toHaveBeenCalled()
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/n1')
    expect(dialogOpen()).toBe(false)
  })

  it('a clean panel is copied and opened too', async () => {
    const m = await mountPanel()
    await openSaveAs()
    await submit('Копія')
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/n1')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('the source panel is not saved', async () => {
    const m = await mountPanel()
    await edit(m)
    await openSaveAs()
    await submit('Копія')
    expect(save).not.toHaveBeenCalled()
  })
})

describe('Save as: errors', () => {
  it('a name conflict (409) shows in the dialog, which stays open; nothing navigates', async () => {
    copy.mockRejectedValueOnce(
      new ApiError({ status: 409, type: 'panel_name_conflict', message: 'x' }),
    )
    const m = await mountPanel()
    await openSaveAs()
    await submit('Дубль')
    expect(dialog()!.textContent).toContain(t('errors.api.panel_name_conflict'))
    expect(dialogOpen()).toBe(true)
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
    expect(m.editor.saving).toBe(false)
  })

  it('a 422 on the name shows under the name field in the dialog', async () => {
    copy.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        type: 'validation',
        message: 'invalid',
        violations: { name: ['Занадто довга'] },
      }),
    )
    const m = await mountPanel()
    await openSaveAs()
    await submit('x')
    expect(dialog()!.textContent).toContain('Занадто довга')
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
    expect(m.editor.saveError).toBeNull()
  })

  it('a 422 on the content is shown in the editor, the dialog closes and the panel stays', async () => {
    copy.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        type: 'validation',
        message: 'invalid',
        violations: { 'content.inputCables[0].voltage': ['Must be greater than 0.'] },
      }),
    )
    const m = await mountPanel()
    await openSaveAs()
    await submit('Копія')
    expect(dialogOpen()).toBe(false)
    expect(text(m)).toContain('Елементи з помилками підсвічено на схемі.')
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
  })

  it('a server failure keeps the dialog with a generic error', async () => {
    copy.mockRejectedValueOnce(new ApiError({ status: 500, type: 'unknown', message: 'boom' }))
    const m = await mountPanel()
    await openSaveAs()
    await submit('Копія')
    expect(dialogOpen()).toBe(true)
    expect(dialog()!.querySelector('.v-alert')?.textContent?.trim()).toBeTruthy()
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
  })
})

describe('Save as: edits made while the request runs', () => {
  it('stays in the source with its newer edit and says the copy was created', async () => {
    const d = deferred<Panel>()
    copy.mockReturnValueOnce(d.promise)
    const m = await mountPanel()
    await edit(m)
    await openSaveAs()
    const pending = submit('Копія')
    await flushPromises()
    await edit(m, 450) // edited while the request is in flight
    const newer = m.editor.content
    d.resolve(panelOf(world, { id: 'n1', name: 'Копія', version: 1 }))
    await pending
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
    expect(m.editor.content).toBe(newer)
    expect(m.editor.dirty).toBe(true)
    expect(text(m)).toContain(t('panels.saveAs.createdStayed', { name: 'Копія' }))
    expect(dialogOpen()).toBe(false)
  })

  it('with a short circuit in the copy both facts are announced', async () => {
    const d = deferred<Panel>()
    copy.mockReturnValueOnce(d.promise)
    const group = { sources: [id(2), id(3)], wireIds: [id(30)], terminals: [] }
    const m = await mountPanel()
    await openSaveAs()
    const pending = submit('Копія')
    await flushPromises()
    await edit(m)
    d.resolve(panelOf(world, { id: 'n1', name: 'Копія', version: 1, shortCircuits: [group] }))
    await pending
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
    expect(text(m)).toContain(t('panels.view.savedWithShortCircuits', { n: 1 }))
    expect(text(m)).toContain(t('panels.saveAs.createdStayed', { name: 'Копія' }))
  })

  it('with a short circuit in the copy and no edits it still opens the copy', async () => {
    copy.mockImplementationOnce(async (_i, name, c) =>
      panelOf(c, {
        id: 'n1',
        name,
        version: 1,
        shortCircuits: [{ sources: [id(2), id(3)], wireIds: [id(30)], terminals: [] }],
      }),
    )
    const m = await mountPanel()
    await openSaveAs()
    await submit('Копія')
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/n1')
  })
})

describe('Ctrl+S / Ctrl+Shift+S in the editor', () => {
  const key = (init: KeyboardEventInit) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))

  it('Ctrl+S saves', async () => {
    const m = await mountPanel()
    await edit(m)
    key({ code: 'KeyS', key: 's', ctrlKey: true })
    await flushPromises()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('Ctrl+S on a Cyrillic layout saves', async () => {
    const m = await mountPanel()
    await edit(m)
    key({ code: 'KeyS', key: 'і', ctrlKey: true })
    await flushPromises()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('Ctrl+Shift+S opens the Save as dialog', async () => {
    await mountPanel()
    key({ code: 'KeyS', key: 'S', ctrlKey: true, shiftKey: true })
    await flushPromises()
    expect(dialog()).not.toBeNull()
  })

  it('Ctrl+S with nothing to save does nothing', async () => {
    await mountPanel()
    key({ code: 'KeyS', key: 's', ctrlKey: true })
    await flushPromises()
    expect(save).not.toHaveBeenCalled()
  })

  it('Ctrl+S is ignored while the Save as dialog is open', async () => {
    const m = await mountPanel()
    await edit(m)
    await openSaveAs()
    key({ code: 'KeyS', key: 's', ctrlKey: true })
    await flushPromises()
    expect(save).not.toHaveBeenCalled()
  })

  it('commits a field that is still being edited before saving', async () => {
    const m = await mountPanel()
    m.editor.select({ kind: 'inputCable', id: id(1) })
    await flushPromises()
    const field =
      document.querySelector<HTMLInputElement>('input[data-testid="input-cable-voltage"]') ??
      [...document.querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === '230')
    expect(field).toBeTruthy()
    field!.focus()
    field!.value = '415'
    field!.dispatchEvent(new Event('input', { bubbles: true }))
    key({ code: 'KeyS', key: 's', ctrlKey: true })
    await flushPromises()
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0]![2].inputCables[0]!.voltage).toBe(415)
    expect(m.editor.dirty).toBe(false)
  })
})

describe('menu actions that leave the open panel ask the leave question first', () => {
  const pick = async (file = new File(['{}'], 'a.json')) => {
    const input = document.querySelector<HTMLInputElement>('[data-testid="import-input"]')!
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    Object.defineProperty(input, 'value', { set: () => {}, get: () => '', configurable: true })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
    await flushPromises()
  }

  it('New panel with unsaved changes asks BEFORE the name dialog, once', async () => {
    const m = await mountPanel()
    await edit(m)
    await chooseFileItem('menu-file-new')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(confirm).toHaveBeenCalledWith(t('panels.view.leaveConfirm'))
    expect(document.querySelector('[data-testid="new-panel-dialog"]')).not.toBeNull()
  })

  it('declining the question opens no dialog and creates nothing', async () => {
    const m = await mountPanel()
    await edit(m)
    confirm.mockReturnValue(false)
    const create = vi.spyOn(panelsApi, 'create')
    await chooseFileItem('menu-file-new')
    expect(document.querySelector('[data-testid="new-panel-dialog"]')).toBeNull()
    expect(create).not.toHaveBeenCalled()
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
  })

  it('a clean panel is not asked', async () => {
    await mountPanel()
    await chooseFileItem('menu-file-new')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('after the approval the navigation to the new panel is not asked again', async () => {
    vi.spyOn(panelsApi, 'create').mockResolvedValue(panelOf(world, { id: 'n2', name: 'Новий' }))
    const m = await mountPanel()
    await edit(m)
    await chooseFileItem('menu-file-new')
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="new-panel-dialog"] input',
    )!
    input.value = 'Новий'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    document
      .querySelector('[data-testid="new-panel-dialog"] form')!
      .dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
    await flushPromises()
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/n2')
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('an edit made after the approval invalidates it: the navigation asks again', async () => {
    vi.spyOn(panelsApi, 'create').mockResolvedValue(panelOf(world, { id: 'n2', name: 'Новий' }))
    const m = await mountPanel()
    await edit(m)
    await chooseFileItem('menu-file-new')
    await edit(m, 500) // typed while the name dialog was open
    const input = document.querySelector<HTMLInputElement>(
      '[data-testid="new-panel-dialog"] input',
    )!
    input.value = 'Новий'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    confirm.mockReturnValue(false) // the user declines the second question
    document
      .querySelector('[data-testid="new-panel-dialog"] form')!
      .dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(m.router.currentRoute.value.fullPath).toBe('/panels/p1')
  })

  it('cancelling the name dialog withdraws the approval: a later navigation asks again', async () => {
    const m = await mountPanel()
    await edit(m)
    await chooseFileItem('menu-file-new')
    const cancel = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="new-panel-dialog"] button'),
    ].find((b) => b.textContent?.trim() === t('common.cancel'))!
    cancel.click()
    await flushPromises()
    confirm.mockClear()
    await m.router.push('/trash')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('Import asks before the file picker, and a chosen file goes home without a second question', async () => {
    const f = vi.spyOn(panelsApi, 'importFile').mockResolvedValue(panelOf(world, { id: 'i1' }))
    const m = await mountPanel()
    await edit(m)
    const input = document.querySelector<HTMLInputElement>('[data-testid="import-input"]')!
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    await chooseFileItem('menu-file-import')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    await pick()
    expect(m.router.currentRoute.value.name).toBe('home')
    expect(f).toHaveBeenCalledTimes(1)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('declining the Import question never opens the picker', async () => {
    const m = await mountPanel()
    await edit(m)
    confirm.mockReturnValue(false)
    const input = document.querySelector<HTMLInputElement>('[data-testid="import-input"]')!
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    await chooseFileItem('menu-file-import')
    expect(click).not.toHaveBeenCalled()
  })

  it('a cancelled file dialog withdraws the approval', async () => {
    const m = await mountPanel()
    await edit(m)
    const input = document.querySelector<HTMLInputElement>('[data-testid="import-input"]')!
    vi.spyOn(input, 'click').mockImplementation(() => {})
    await chooseFileItem('menu-file-import')
    input.dispatchEvent(new Event('cancel'))
    confirm.mockClear()
    await m.router.push('/trash')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('Restore from a copy asks the same way', async () => {
    const m = await mountPanel()
    await edit(m)
    const input = document.querySelector<HTMLInputElement>('[data-testid="restore-input"]')!
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    await openMenu('file')
    ;(document.querySelector('[data-testid="menu-file-backup"]') as HTMLElement).click()
    await flushPromises()
    ;(document.querySelector('[data-testid="menu-file-restore"]') as HTMLElement).click()
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    void m
  })
})
