import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { fullPanelJson, jsonResponse, ldList, problem, routeFetch } from '@/test/http'
import { mountView } from '@/test/mountView'
import {
  isDisabled,
  menuEl,
  mountMenuBar,
  openMenu,
  settle,
  signIn,
  unmountMenuBars,
} from '@/test/menu'
import { t } from '@/i18n'
import HomeView from '../HomeView.vue'
import TrashView from '../TrashView.vue'

let clicks: { href: string; download: string }[]

beforeEach(() => {
  vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1')
  clicks = []
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:f'), revokeObjectURL: vi.fn() }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ href: this.href, download: this.download })
  })
})
afterEach(() => {
  unmountMenuBars()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const p = (id: string, name = id, extra: Record<string, unknown> = {}) =>
  fullPanelJson({ id, name, ...extra })
const buttonByText = (w: VueWrapper, text: string) =>
  w.findAll('button').find((b) => b.text() === text)!
const exportButtons = (w: VueWrapper) =>
  w.findAll('button').filter((b) => b.text() === t('panels.file.export'))
const alerts = (w: VueWrapper) => w.findAll('.v-alert').map((a) => a.text())
const fileResponse = (name = 'a') =>
  new Response('{"formatVersion":1}', {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${name}.json"`,
    },
  })

/** The home page with the app menu next to it (the import is started from the menu's file input). */
async function mountHome() {
  const m = await mountView(HomeView, '/', {}, (pinia) => signIn(pinia))
  mountMenuBar(m.pinia, m.router)
  await flushPromises()
  return m
}

/** Chooses a file in the menu's hidden input; returns a spy on the input's `value` reset. */
async function choose(_wrapper: VueWrapper, file: File) {
  const input = document.querySelector<HTMLInputElement>('[data-testid="import-input"]')!
  const reset = vi.fn()
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  Object.defineProperty(input, 'value', { set: reset, configurable: true })
  input.dispatchEvent(new Event('change'))
  await settle()
  return reset
}
const jsonFile = () => new File(['{"formatVersion":1}'], 'щит.json', { type: 'application/json' })

describe('HomeView import', () => {
  it('imports, refreshes the list and shows a success alert with an Open link', async () => {
    let imported = false
    const f = routeFetch({
      'GET /panels?page=1': () =>
        ldList(imported ? [p('a', 'A'), p('n', 'Новий (імпорт)')] : [p('a', 'A')]),
      'POST /panels/import': () => {
        imported = true
        return jsonResponse(201, p('n', 'Новий (імпорт)'))
      },
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    const file = jsonFile()
    const reset = await choose(wrapper, file)
    await flushPromises()

    const post = f.calls.find((c) => c.key === 'POST /panels/import')!
    expect(post.init.body).toBe(file)
    expect((post.init.headers as Record<string, string>)['Accept-Language']).toBe('uk')
    expect(f.count('GET /panels?page=1')).toBe(2)
    expect(wrapper.findAll('.panel-list a').map((l) => l.text())).toContain('Новий (імпорт)')
    const status = wrapper.get('[role="status"]')
    expect(status.text()).toContain(t('panels.file.imported', { name: 'Новий (імпорт)' }))
    const open = status.get('a')
    expect(open.text()).toBe(t('panels.file.open'))
    expect(open.attributes('href')).toBe('/panels/n')
    expect(reset).toHaveBeenCalledWith('')
  })

  it('warns when the imported panel has short circuits', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        jsonResponse(
          201,
          p('n', 'Щит', {
            shortCircuits: [{ sources: ['a', 'b'], wireIds: ['w'], terminals: [] }],
          }),
        ),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await choose(wrapper, jsonFile())
    await flushPromises()
    const text = wrapper.get('[role="status"]').text()
    expect(text).toContain(t('panels.file.importedShortCircuits', { name: 'Щит', n: 1 }))
    expect(text).not.toBe(t('panels.file.imported', { name: 'Щит' }))
  })

  it('lists the 422 violations (with paths) and creates nothing in the list', async () => {
    const f = routeFetch({
      'GET /panels?page=1': () => ldList([p('a', 'A')]),
      'POST /panels/import': () =>
        jsonResponse(422, {
          violations: [
            { propertyPath: '', message: 'bad json', code: 'import.invalid_json' },
            {
              propertyPath: 'content.railWidthModules',
              message: 'type',
              code: 'import.invalid_type',
              parameters: { expected: 'integer' },
            },
          ],
        }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await choose(wrapper, jsonFile())
    await flushPromises()
    const items = wrapper.findAll('.v-alert li').map((li) => li.text())
    expect(items).toEqual([
      t('violations.import.invalid_json'),
      `content.railWidthModules: ${t('violations.import.invalid_type', { expected: t('domain.jsonType.integer') })}`,
    ])
    expect(alerts(wrapper).join(' ')).toContain(t('panels.file.importFailed'))
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    // the list is re-read after every finished import (a bulk one may partly succeed), nothing new appears
    expect(f.count('POST /panels/import')).toBe(1)
    expect(wrapper.findAll('.panel-list a').map((l) => l.text())).toEqual(['A'])
  })

  it.each([
    [413, 'payload_too_large', 'panels.file.tooLarge'],
    [415, 'unsupported_media_type', 'panels.file.unsupportedType'],
  ] as const)('shows the %i answer as an error', async (status, type, key) => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () => problem(status, type),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await choose(wrapper, jsonFile())
    await flushPromises()
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([t(key)])
  })

  it('rejects a file over 6 MiB without uploading it', async () => {
    const f = routeFetch({ 'GET /panels?page=1': () => ldList([]) })
    const { wrapper } = await mountHome()
    await flushPromises()
    const big = jsonFile()
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 + 1 })
    await choose(wrapper, big)
    await flushPromises()
    expect(f.calls.map((c) => c.key).filter((k) => k.startsWith('POST'))).toEqual([])
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([t('panels.file.tooLarge')])
  })

  it('disables the Import menu item while importing and ignores a second file', async () => {
    let finish!: (r: Response) => void
    const f = routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () => new Promise<Response>((r) => (finish = r)) as never,
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await choose(wrapper, jsonFile())
    await flushPromises()
    await openMenu('file')
    expect(isDisabled(menuEl('menu-file-import'))).toBe(true)
    await choose(wrapper, jsonFile())
    expect(f.count('POST /panels/import')).toBe(1)
    finish(jsonResponse(201, p('n', 'Щит')))
    await settle()
    expect(isDisabled(menuEl('menu-file-import'))).toBeFalsy()
  })

  it('does nothing when the file dialog is cancelled (no file)', async () => {
    const f = routeFetch({ 'GET /panels?page=1': () => ldList([]) })
    const { wrapper } = await mountHome()
    await flushPromises()
    const input = document.querySelector<HTMLInputElement>('[data-testid="import-input"]')!
    Object.defineProperty(input, 'files', { value: [], configurable: true })
    input.dispatchEvent(new Event('change'))
    await settle()
    void wrapper
    expect(f.count('POST /panels/import')).toBe(0)
  })

  it('a new import clears the previous result', async () => {
    let fail = false
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        fail ? problem(415, 'unsupported_media_type') : jsonResponse(201, p('n', 'Щит')),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await choose(wrapper, jsonFile())
    await flushPromises()
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
    fail = true
    await choose(wrapper, jsonFile())
    await flushPromises()
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.findAll('.v-alert li')).toHaveLength(1)
  })
})

describe('HomeView per-panel export', () => {
  it('downloads the panel file and shows the notice', async () => {
    const f = routeFetch({
      'GET /panels?page=1': () => ldList([p('a', 'Alpha'), p('b', 'Beta')]),
      'GET /panels/b/export': () => fileResponse('Beta'),
    })
    const { wrapper } = await mountView(HomeView)
    await flushPromises()
    expect(exportButtons(wrapper)).toHaveLength(2)
    await exportButtons(wrapper)[1]!.trigger('click')
    await flushPromises()
    expect(f.count('GET /panels/b/export')).toBe(1)
    expect(clicks).toEqual([{ href: 'blob:f', download: 'Beta.json' }])
    expect(wrapper.get('[role="status"]').text()).toBe(
      t('panels.file.exported', { name: 'Beta.json' }),
    )
  })

  it('shows the failure lines when the export is refused', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a', 'Alpha')]),
      'GET /panels/a/export': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'old', code: 'export.layout_outdated' }],
        }),
    })
    const { wrapper } = await mountView(HomeView)
    await flushPromises()
    await exportButtons(wrapper)[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([
      t('panels.file.exportFailed'),
      t('violations.export.layout_outdated'),
    ])
    expect(clicks).toHaveLength(0)
  })

  it('disables the export buttons while one export runs', async () => {
    let finish!: (r: Response) => void
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a'), p('b')]),
      'GET /panels/a/export': () => new Promise<Response>((r) => (finish = r)) as never,
    })
    const { wrapper } = await mountView(HomeView)
    await flushPromises()
    await exportButtons(wrapper)[0]!.trigger('click')
    await flushPromises()
    expect(exportButtons(wrapper).every((b) => b.attributes('disabled') !== undefined)).toBe(true)
    finish(fileResponse('a'))
    await flushPromises()
    expect(exportButtons(wrapper).every((b) => b.attributes('disabled') === undefined)).toBe(true)
  })
})

describe('TrashView per-panel export', () => {
  const trashed = (id: string, name = id) => p(id, name, { deletedAt: '2026-01-03T10:00:00+00:00' })

  it('exports a trashed panel', async () => {
    const f = routeFetch({
      'GET /panels/trash?page=1': () => ldList([trashed('t', 'Old')]),
      'GET /panels/t/export': () => fileResponse('Old'),
    })
    const { wrapper } = await mountView(TrashView)
    await flushPromises()
    await buttonByText(wrapper, t('panels.file.export')).trigger('click')
    await flushPromises()
    expect(f.count('GET /panels/t/export')).toBe(1)
    expect(clicks).toEqual([{ href: 'blob:f', download: 'Old.json' }])
    expect(wrapper.get('[role="status"]').text()).toBe(
      t('panels.file.exported', { name: 'Old.json' }),
    )
  })

  it('shows the restore hint for an outdated layout', async () => {
    routeFetch({
      'GET /panels/trash?page=1': () => ldList([trashed('t', 'Old')]),
      'GET /panels/t/export': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'old', code: 'export.layout_outdated' }],
        }),
    })
    const { wrapper } = await mountView(TrashView)
    await flushPromises()
    await buttonByText(wrapper, t('panels.file.export')).trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([
      t('panels.file.exportFailed'),
      t('panels.file.outdatedTrashed'),
    ])
    expect(clicks).toHaveLength(0)
  })

  it('shows a generic error for a server failure', async () => {
    routeFetch({
      'GET /panels/trash?page=1': () => ldList([trashed('t')]),
      'GET /panels/t/export': () => jsonResponse(500, {}),
    })
    const { wrapper } = await mountView(TrashView)
    await flushPromises()
    await buttonByText(wrapper, t('panels.file.export')).trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.v-alert li').length).toBeGreaterThanOrEqual(2)
    expect(clicks).toHaveLength(0)
  })
})
