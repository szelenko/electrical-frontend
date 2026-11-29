/** The editor toolbar: in the app bar from lg up, a row in the page otherwise. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import {
  content,
  cw,
  element,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
} from '@/domain/__tests__/helpers'
import { MAX_WIRES } from '@/domain/limits'
import { t } from '@/i18n'
import { resetViewport, setViewport } from '@/test/viewport'
import { mountEditor, stubLayout } from './harness'

const base = content({
  inputCables: [inputCable(1, [2, 3])],
  rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])],
})

function addTarget() {
  const target = document.createElement('div')
  target.id = 'app-header-center'
  document.body.append(target)
  return target
}
const toolbar = () => document.body.querySelector<HTMLElement>('[role="toolbar"]')
const deleteBtn = () =>
  document.body.querySelector<HTMLButtonElement>(
    `[aria-label="${t('editor.toolbar.deleteSelected')}"]`,
  )

beforeEach(() => stubLayout())
afterEach(async () => {
  await resetViewport()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('EditorToolbar placement', () => {
  it('lg and up: teleported into #app-header-center', async () => {
    await setViewport(1400)
    const target = addTarget()
    const { wrapper } = await mountEditor(base, { toolbar: true })
    expect(target.contains(toolbar())).toBe(true)
    expect(wrapper.find('[role=toolbar]').exists()).toBe(false)
    expect(toolbar()!.classList.contains('in-header')).toBe(true)
  })

  it('below lg: stays a row in the page even when the slot exists', async () => {
    await setViewport(1100)
    const target = addTarget()
    const { wrapper } = await mountEditor(base, { toolbar: true })
    expect(target.contains(toolbar())).toBe(false)
    expect(wrapper.find('[role=toolbar]').exists()).toBe(true)
    expect(toolbar()!.classList.contains('in-header')).toBe(false)
  })

  it('without the slot (a view mounted alone) it stays in place at any width', async () => {
    await setViewport(1700)
    const { wrapper } = await mountEditor(base, { toolbar: true })
    expect(wrapper.find('[role=toolbar]').exists()).toBe(true)
  })

  it('no longer holds the add buttons (rail, cables, elements)', async () => {
    await setViewport(1400)
    await mountEditor(base, { toolbar: true })
    for (const id of ['add-rail', 'add-input-cable', 'add-output-cable', 'add-element-button']) {
      expect(toolbar()!.querySelector(`[data-testid="${id}"]`)).toBeNull()
    }
  })
})

describe('EditorToolbar delete button', () => {
  it('is icon-only, found by its aria-label, and disabled without a selection', async () => {
    await setViewport(1400)
    addTarget()
    await mountEditor(base, { toolbar: true })
    expect(deleteBtn()).not.toBeNull()
    expect(deleteBtn()!.textContent?.trim()).toBe('')
    expect(deleteBtn()!.disabled).toBe(true)
  })

  it('deletes the selected item', async () => {
    await setViewport(1400)
    addTarget()
    const { store } = await mountEditor(base, { toolbar: true })
    store.select({ kind: 'element', id: id(20) })
    await flushPromises()
    expect(deleteBtn()!.disabled).toBe(false)
    deleteBtn()!.click()
    await flushPromises()
    expect(store.content!.rails[0]!.elements).toHaveLength(0)
  })

  it('stays disabled on a read-only panel even with a selection', async () => {
    await setViewport(1400)
    addTarget()
    const { store } = await mountEditor(base, {
      toolbar: true,
      panel: { deletedAt: '2026-02-01T00:00:00+00:00' },
    })
    store.select({ kind: 'element', id: id(20) })
    await flushPromises()
    expect(deleteBtn()!.disabled).toBe(true)
  })
})

describe('EditorToolbar wire limit', () => {
  const full = () =>
    content({
      inputCables: [inputCable(1, [2, 3])],
      rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])],
      wires: Array.from({ length: MAX_WIRES }, (_, i) =>
        panelWire(1000 + i, cw(id(2)), pole(id(20), 0, 'input')),
      ),
    })

  it('shows no limit hint below the limit', async () => {
    await setViewport(1400)
    addTarget()
    await mountEditor(base, { toolbar: true })
    expect(toolbar()!.querySelector('.limit')).toBeNull()
  })

  it('in the app bar the limit is an icon with the reason as aria-label', async () => {
    await setViewport(1400)
    addTarget()
    await mountEditor(full(), { toolbar: true })
    const hint = toolbar()!.querySelector('.limit')!
    expect(hint.getAttribute('aria-label')).toBe(t('editor.reason.wireLimit', { max: MAX_WIRES }))
    expect(hint.textContent?.trim()).toBe('')
  })

  it('in the page row the limit is visible text', async () => {
    await setViewport(1100)
    await mountEditor(full(), { toolbar: true })
    expect(toolbar()!.querySelector('.limit')!.textContent).toContain(
      t('editor.reason.wireLimit', { max: MAX_WIRES }),
    )
  })
})
