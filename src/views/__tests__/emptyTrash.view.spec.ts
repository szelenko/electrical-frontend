import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { fullPanelJson, jsonResponse, ldList, problem, routeFetch } from '@/test/http'
import { mountView } from '@/test/mountView'
import { hasDialog } from '@/test/a11y'
import { applyLocale, t } from '@/i18n'
import TrashView from '../TrashView.vue'

beforeEach(() => vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1'))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  applyLocale('uk')
  document.body.innerHTML = ''
})

const trashed = (id: string) =>
  fullPanelJson({ id, name: id, deletedAt: '2026-01-03T10:00:00+00:00' })
const body = () => new DOMWrapper(document.body)
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const click = async (id: string) => {
  q(id)!.click()
  await flushPromises()
}
let page: VueWrapper
async function openTrash() {
  const m = await mountView(TrashView)
  await flushPromises()
  page = m.wrapper
  return m
}
const clickEmpty = async () => {
  await page.get('[data-testid="empty-trash"]').trigger('click')
  await flushPromises()
}
const errorEl = () => {
  const el = page.find('[data-testid="empty-trash-error"]')
  return el.exists() ? el.element : null
}
const result = (w: VueWrapper) => w.find('[data-testid="empty-trash-result"]')

/** A trash that holds `items` panels; the DELETE answers come from `rounds` in order (the last repeats). */
function trashServer(total: number, rounds: (() => Response)[]) {
  let left = total
  let i = 0
  const f = routeFetch({
    'GET /panels/trash?page=1': () =>
      ldList(
        Array.from({ length: Math.min(left, 3) }, (_, k) => trashed(`t${k}`)),
        left,
      ),
    'DELETE /panels/trash': () => {
      const r = rounds[Math.min(i++, rounds.length - 1)]!()
      return r
    },
  })
  return { f, setLeft: (n: number) => (left = n) }
}
const round = (deleted: number, remaining: boolean, after?: () => void) => () => {
  after?.()
  return jsonResponse(200, { deleted, remaining })
}

describe('TrashView: empty trash', () => {
  it('is not offered for an empty trash', async () => {
    trashServer(0, [])
    const { wrapper } = await openTrash()
    expect(wrapper.find('[data-testid="empty-trash"]').exists()).toBe(false)
  })

  it('asks first, with the real count, and sends nothing before the confirmation', async () => {
    const { f } = trashServer(5, [round(5, false)])
    await openTrash()
    await clickEmpty()
    expect(hasDialog(body())).toBe(true)
    expect(q('empty-trash-dialog')!.textContent).toContain(t('panels.trash.emptyConfirm', { n: 5 }))
    expect(f.count('DELETE /panels/trash')).toBe(0)
  })

  it('Cancel closes the dialog without deleting anything', async () => {
    const { f } = trashServer(5, [round(5, false)])
    const { wrapper } = await openTrash()
    await clickEmpty()
    await click('empty-trash-cancel')
    expect(hasDialog(body())).toBe(false)
    expect(f.count('DELETE /panels/trash')).toBe(0)
    expect(result(wrapper).exists()).toBe(false)
  })

  it('confirming deletes, reports the count and reloads the list', async () => {
    let left = 3
    const f = routeFetch({
      'GET /panels/trash?page=1': () =>
        ldList(
          Array.from({ length: left }, (_, k) => trashed(`t${k}`)),
          left,
        ),
      'DELETE /panels/trash': () => {
        left = 0
        return jsonResponse(200, { deleted: 3, remaining: false })
      },
    })
    const { wrapper } = await openTrash()
    f.calls.length = 0
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(f.calls.map((c) => c.key)).toEqual(['DELETE /panels/trash', 'GET /panels/trash?page=1'])
    expect(result(wrapper).text()).toBe(t('panels.trash.emptied', { n: 3 }))
    expect(hasDialog(body())).toBe(false)
    expect(wrapper.text()).toContain(t('panels.trash.empty'))
    expect(wrapper.find('[data-testid="empty-trash"]').exists()).toBe(false)
  })

  it('repeats while the server reports remaining and sums the counts', async () => {
    const { f } = trashServer(25, [round(10, true), round(10, true), round(5, false)])
    const { wrapper } = await openTrash()
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(f.count('DELETE /panels/trash')).toBe(3)
    expect(result(wrapper).text()).toBe(t('panels.trash.emptied', { n: 25 }))
  })

  it('stops when a round deletes nothing and says the trash may still hold panels', async () => {
    const { f } = trashServer(9, [round(4, true), round(0, true), round(5, false)])
    const { wrapper } = await openTrash()
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(f.count('DELETE /panels/trash')).toBe(2)
    expect(result(wrapper).text()).toBe(t('panels.trash.emptiedPartial', { n: 4 }))
  })

  it('with nothing deleted and panels remaining it still shows the try-again notice', async () => {
    trashServer(9, [round(0, true)])
    const { wrapper } = await openTrash()
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(result(wrapper).text()).toBe(t('panels.trash.emptiedPartial', { n: 0 }))
  })

  it('stops after 50 rounds and reports a partial result', async () => {
    const { f } = trashServer(500, [round(1, true)])
    const { wrapper } = await openTrash()
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(f.count('DELETE /panels/trash')).toBe(50)
    expect(result(wrapper).text()).toBe(t('panels.trash.emptiedPartial', { n: 50 }))
  })

  it('an error mid-way shows the error AND the partial count, then reloads the list', async () => {
    const { f } = trashServer(30, [round(10, true), () => problem(429, 'rate_limited')])
    const { wrapper } = await openTrash()
    f.calls.length = 0
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(errorEl()!.textContent).toContain(t('errors.api.rate_limited'))
    expect(result(wrapper).text()).toBe(t('panels.trash.emptiedPartial', { n: 10 }))
    expect(f.calls[f.calls.length - 1]!.key).toBe('GET /panels/trash?page=1')
  })

  it('an error on the first call shows the error plus the try-again notice, and keeps the list', async () => {
    trashServer(4, [() => problem(500, 'unknown')])
    const { wrapper } = await openTrash()
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(errorEl()).not.toBeNull()
    expect(result(wrapper).text()).toBe(t('panels.trash.emptiedPartial', { n: 0 }))
    expect(wrapper.findAll('.panel-list .v-list-item').length).toBeGreaterThan(0)
    expect(hasDialog(body())).toBe(false)
  })

  it('a network failure shows the generic error', async () => {
    trashServer(4, [])
    await openTrash()
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit = {}) =>
        init.method === 'DELETE'
          ? Promise.reject(new TypeError('offline'))
          : Promise.resolve(ldList([trashed('t0')], 4)),
      ),
    )
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(errorEl()!.textContent).not.toBe('')
  })

  it('the result can be dismissed, and the next run clears the previous result and error', async () => {
    let n = 0
    routeFetch({
      'GET /panels/trash?page=1': () => ldList([trashed('t0')], 1),
      'DELETE /panels/trash': () =>
        ++n === 1 ? problem(500, 'unknown') : jsonResponse(200, { deleted: 1, remaining: false }),
    })
    const m = await openTrash()
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(errorEl()).not.toBeNull()
    await clickEmpty()
    await click('empty-trash-confirm')
    expect(errorEl()).toBeNull()
    expect(result(m.wrapper).text()).toBe(t('panels.trash.emptied', { n: 1 }))
    result(m.wrapper).get('button').element.click()
    await flushPromises()
    expect(result(m.wrapper).exists()).toBe(false)
  })

  it('the notices follow the language', async () => {
    trashServer(1, [round(1, false)])
    const { wrapper } = await openTrash()
    await clickEmpty()
    await click('empty-trash-confirm')
    applyLocale('en')
    await flushPromises()
    expect(result(wrapper).text()).toBe('Trash emptied: 1 panel deleted.')
  })
})
