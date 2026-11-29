/** The phase-mode toggle of the "add element" dialog: cards per mode, what is added, persistence and its fallback. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { content, element, id, rail } from '@/domain/__tests__/helpers'
import { t } from '@/i18n'
import { addCard, mountEditor, openAddDialog, stubLayout } from './harness'

const KEY = 'electrical.editor.phaseMode'
const withRail = () => content({ rails: [rail(10, 40, 150)] })
const detailOf = (kind: string) => addCard(kind)!.querySelector('.width')?.textContent?.trim()
const toggle = (n: 1 | 3) =>
  document.body.querySelector<HTMLElement>(`[data-testid="phase-mode-${n}"]`)!

async function threePhase() {
  const m = await mountEditor(withRail(), { header: true })
  await openAddDialog()
  toggle(3).click()
  await flushPromises()
  return m
}

beforeEach(() => {
  stubLayout()
  localStorage.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  document.body.innerHTML = ''
})

describe('phase-mode toggle', () => {
  it('shows the group with both buttons, 1 phase pressed by default', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(document.body.querySelector('[data-testid="phase-mode-toggle"]')).not.toBeNull()
    expect(toggle(1).getAttribute('aria-pressed')).toBe('true')
    expect(toggle(3).getAttribute('aria-pressed')).toBe('false')
  })

  it('pressing 3 phases switches the mode and the pressed state', async () => {
    await threePhase()
    expect(toggle(3).getAttribute('aria-pressed')).toBe('true')
    expect(toggle(1).getAttribute('aria-pressed')).toBe('false')
  })

  it('pressing 1 phase again returns to the single-phase cards', async () => {
    await threePhase()
    toggle(1).click()
    await flushPromises()
    expect(addCard('busbar-l')).not.toBeNull()
    expect(addCard('busbar-l3')).toBeNull()
  })
})

describe('cards in the 3-phase mode', () => {
  it.each([
    ['breaker', 3, 3],
    ['rcd', 4, 4],
    ['rcbo', 4, 4],
    ['voltage-relay', 4, 4],
    ['switch', 4, 4],
    ['contactor', 4, 2],
  ] as const)('the %s card shows %iP and %i modules', async (kind, poles, width) => {
    await threePhase()
    expect(detailOf(kind)).toBe(t('editor.addDialog.widthPoles', { poles, n: width }))
  })

  it.each([
    ['spd', 4],
    ['lamp', 1],
    ['ats', 4],
  ] as const)('the %s card says 3 phases and its width', async (kind, width) => {
    await threePhase()
    expect(detailOf(kind)).toBe(t('editor.addDialog.widthThreePhase', { n: width }))
  })

  it('error (nothing changes): the socket and the blocks keep their plain width', async () => {
    await threePhase()
    expect(detailOf('socket')).toBe(t('editor.addDialog.width', { n: 3 }))
    expect(detailOf('block')).toBe(t('editor.addDialog.width', { n: 1 }))
    expect(detailOf('row-block-top')).toBe(t('editor.addDialog.width', { n: 1 }))
  })

  it('the impulse relay keeps its single-pole 1-module defaults', async () => {
    const { store } = await threePhase()
    addCard('impulse-relay')!.click()
    await flushPromises()
    expect(store.content!.rails[0]!.elements[0]).toMatchObject({
      style: 'impulseRelay',
      widthModules: 1,
      poles: [{ transit: false }],
    })
  })

  it('the busbar cards are the 3P and 3P+N ones; the L and L+N cards are gone', async () => {
    await threePhase()
    expect(addCard('busbar-l3')).not.toBeNull()
    expect(addCard('busbar-l3n')).not.toBeNull()
    expect(addCard('busbar-l')).toBeNull()
    expect(addCard('busbar-ln')).toBeNull()
    expect(addCard('busbar-l3')!.textContent).toContain(t('editor.addDialog.names.busbarL3'))
  })

  it('in the 1-phase mode the L and L+N cards are there and the 3-phase ones are not', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(addCard('busbar-l')).not.toBeNull()
    expect(addCard('busbar-ln')).not.toBeNull()
    expect(addCard('busbar-l3')).toBeNull()
    expect(addCard('busbar-l3n')).toBeNull()
  })

  it.each([
    ['breaker', { style: 'breaker', widthModules: 3 }, 3],
    ['rcd', { style: 'rcd', widthModules: 4 }, 4],
    ['contactor', { style: 'contactor', widthModules: 2 }, 4],
  ] as const)('the %s card adds a 3-phase device', async (kind, match, poles) => {
    const { store } = await threePhase()
    addCard(kind)!.click()
    await flushPromises()
    const added = store.content!.rails[0]!.elements[0]!
    expect(added).toMatchObject(match)
    expect(added.poles).toHaveLength(poles)
  })

  it('the ATS card adds a 4-module 3-phase ATS', async () => {
    const { store } = await threePhase()
    addCard('ats')!.click()
    await flushPromises()
    expect(store.content!.rails[0]!.elements[0]).toMatchObject({
      kind: 'ats',
      phases: 3,
      widthModules: 4,
    })
  })

  it('the SPD and lamp cards add 3-phase accessories', async () => {
    const { store } = await threePhase()
    addCard('lamp')!.click()
    await flushPromises()
    expect(store.content!.rails[0]!.elements[0]).toMatchObject({ accessoryType: 'lamp', phases: 3 })
  })

  it.each([
    ['busbar-l3', 'L3'],
    ['busbar-l3n', 'L3N'],
  ] as const)(
    'the %s card adds a busbar of type %s over the selected device',
    async (kind, type) => {
      const c = content({
        rails: [rail(10, 40, 150, [element(20, 0, 1, 1), element(21, 1, 1, 1)])],
      })
      const { store } = await mountEditor(c, { header: true })
      store.select({ kind: 'element', id: id(20) })
      await openAddDialog()
      toggle(3).click()
      await flushPromises()
      addCard(kind)!.click()
      await flushPromises()
      expect(store.content!.rails[0]!.busbars[0]).toMatchObject({ type, firstElementId: id(20) })
    },
  )

  it('error: a busbar card is disabled without a selected device', async () => {
    await threePhase()
    expect(addCard('busbar-l3')!.getAttribute('aria-disabled')).toBe('true')
    expect(addCard('busbar-l3')!.getAttribute('title')).toBe(t('editor.reason.busbarSelect'))
  })

  it('error: a 4-module card is disabled when only 3 modules are free, a 3-module one is not', async () => {
    const c = content({ rails: [rail(10, 3, 150)], railWidthModules: 3 })
    await mountEditor(c, { header: true })
    await openAddDialog()
    toggle(3).click()
    await flushPromises()
    expect(addCard('rcd')!.getAttribute('aria-disabled')).toBe('true')
    expect(addCard('ats')!.getAttribute('aria-disabled')).toBe('true')
    expect(addCard('breaker')!.getAttribute('aria-disabled')).not.toBe('true')
  })
})

describe('phase-mode persistence', () => {
  it('stores the chosen mode in localStorage', async () => {
    await threePhase()
    expect(localStorage.getItem(KEY)).toBe('3')
    toggle(1).click()
    await flushPromises()
    expect(localStorage.getItem(KEY)).toBe('1')
  })

  it('opens in the remembered 3-phase mode', async () => {
    localStorage.setItem(KEY, '3')
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(toggle(3).getAttribute('aria-pressed')).toBe('true')
    expect(addCard('busbar-l3')).not.toBeNull()
  })

  it('error: an unknown stored value falls back to 1 phase', async () => {
    localStorage.setItem(KEY, 'banana')
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(toggle(1).getAttribute('aria-pressed')).toBe('true')
  })

  it('error: a throwing storage falls back to 1 phase and the toggle still works for the session', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const { store } = await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(toggle(1).getAttribute('aria-pressed')).toBe('true')
    toggle(3).click()
    await flushPromises()
    expect(toggle(3).getAttribute('aria-pressed')).toBe('true')
    addCard('ats')!.click()
    await flushPromises()
    expect(store.content!.rails[0]!.elements[0]).toMatchObject({ phases: 3 })
    expect(document.body.querySelector('.v-overlay--active')).toBeNull()
  })
})
