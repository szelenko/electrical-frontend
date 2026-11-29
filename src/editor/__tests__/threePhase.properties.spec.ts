/** Properties panels of the three-phase variants: the ATS phases select and the busbar type select / warning. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import {
  addAuto,
  ats,
  block,
  busbar,
  content,
  cw,
  element,
  feed,
  id,
  inputCable,
  pole,
  rail,
  run,
  term,
} from '@/domain/__tests__/helpers'
import type { BusbarType, PanelContent } from '@/domain/panelContent'
import { t } from '@/i18n'
import { choose, selectDisabled, selectIn, selectValue } from '@/test/vuetifySelect'
import { mountEditor, stubLayout } from './harness'

beforeEach(() => {
  stubLayout()
  localStorage.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

type Mounted = Awaited<ReturnType<typeof mountEditor>>
const section = (m: Mounted, name: string) => m.wrapper.get(`section[aria-label="${name}"]`)
const titles = (select: ReturnType<typeof selectIn>) =>
  (select.props('items') as { title: string; value: unknown }[]).map((i) => i.title)

describe('ATS properties: phases', () => {
  const S = 'Властивості АВР'
  /** A 4-module ATS with a wire on every terminal of its phases (inputs to cable wires, outputs to a block). */
  function world(phases: 1 | 3): PanelContent {
    const inputs = phases === 3 ? 8 : 4
    const outputs = phases === 3 ? 4 : 2
    let c = content({
      inputCables: [inputCable(1, [2, 3, 4, 5]), inputCable(6, [7, 8, 9, 10])],
      rails: [rail(80, 40, 150, [ats(20, 0, 4, { phases })], [block(40, 6, 1, 4)])],
    })
    for (let i = 0; i < inputs; i++) {
      c = run(c, addAuto(30 + i, cw(id(2 + i + (i > 3 ? 1 : 0))), pole(id(20), i, 'input'))).content
    }
    for (let o = 0; o < outputs; o++) {
      c = run(c, addAuto(50 + o, pole(id(20), o, 'output'), term(id(40), o))).content
    }
    return c
  }
  const open = async (phases: 1 | 3, over: Parameters<typeof mountEditor>[1] = {}) => {
    const m = await mountEditor(world(phases), { properties: true, ...over })
    m.store.select({ kind: 'element', id: id(20) })
    await nextTick()
    return m
  }
  const phasesSelect = (m: Mounted) => selectIn(section(m, S), t('props.phases'))

  it('offers 1 and 3 and shows the stored value', async () => {
    const m = await open(3)
    expect(titles(phasesSelect(m))).toEqual(['1', '3'])
    expect(selectValue(phasesSelect(m))).toBe(3)
  })

  it('3 -> 1 is one undoable entry that deletes the wires on the vanished terminals and says so', async () => {
    const m = await open(3)
    await choose(phasesSelect(m), 1)
    expect(m.store.content?.rails[0]?.elements[0]).toMatchObject({ phases: 1, widthModules: 4 })
    expect(m.store.content?.wires).toHaveLength(6)
    expect(m.store.undoLabel && t(m.store.undoLabel)).toBe('Змінити кількість фаз АВР')
    expect(m.ctx.notice.value?.text).toContain(t('editor.removedWires', { n: 6 }))
    m.store.undo()
    expect(m.store.content?.rails[0]?.elements[0]).toMatchObject({ phases: 3 })
    expect(m.store.content?.wires).toHaveLength(12)
    expect(m.store.canUndo).toBe(false)
  })

  it('1 -> 3 deletes nothing', async () => {
    const m = await open(1)
    await choose(phasesSelect(m), 3)
    expect(m.store.content?.rails[0]?.elements[0]).toMatchObject({ phases: 3 })
    expect(m.store.content?.wires).toHaveLength(6)
    expect(m.ctx.notice.value?.text ?? '').not.toContain(t('editor.removedWires', { n: 1 }))
  })

  it('the 3-phase hint warns about the wires of the other phases, the 1-phase one does not', async () => {
    expect(section(await open(3), S).text()).toContain('Перехід на 1 фазу видалить проводи')
    document.body.innerHTML = ''
    expect(section(await open(1), S).text()).not.toContain('Перехід на 1 фазу')
  })

  it('error: the select is disabled on a read-only panel and an invalid value is rejected', async () => {
    const m = await open(3, { panel: { deletedAt: '2026-02-01T00:00:00+00:00' } })
    expect(selectDisabled(phasesSelect(m))).toBe(true)
    const open2 = await open(3)
    await choose(phasesSelect(open2), 2)
    expect(open2.store.content?.rails[0]?.elements[0]).toMatchObject({ phases: 3 })
    expect(open2.store.canUndo).toBe(false)
  })
})

describe('busbar properties: type and the unjoined-neutral warning', () => {
  const S = 'Властивості шини'
  /** Three 2-pole devices under a busbar of `type`, with a wire on each feed role the type has. */
  function world(type: BusbarType, poles = [2, 2, 2]): PanelContent {
    const els = poles.map((p, i) => element(20 + i, i, 1, p))
    let c = content({
      inputCables: [inputCable(1, [2, 3, 4, 5])],
      rails: [rail(10, 24, 150, els, [], [busbar(60, type, id(20), poles.length)])],
    })
    const roles = { L: [0], LN: [0, 1], L3: [0, 2, 3], L3N: [0, 2, 3, 1] }[type]
    for (const r of roles) c = run(c, addAuto(30 + r, cw(id(2 + r)), feed(id(60), r))).content
    return c
  }
  const open = async (c: PanelContent, over: Parameters<typeof mountEditor>[1] = {}) => {
    const m = await mountEditor(c, { properties: true, ...over })
    m.store.select({ kind: 'busbar', id: id(60) })
    await nextTick()
    return m
  }
  const typeSelect = (m: Mounted) => selectIn(section(m, S), t('props.busbar.type'))
  const warning = (m: Mounted) => m.wrapper.find('[data-testid="busbar-neutral-warning"]')

  it('the type select lists L, L+N, 3P, 3P+N and shows the stored type', async () => {
    const m = await open(world('L3'))
    expect(titles(typeSelect(m))).toEqual(['L', 'L+N', '3P', '3P+N'])
    expect(selectValue(typeSelect(m))).toBe('L3')
  })

  it('L3N -> L3 drops the N wire as one undoable entry and mentions the re-phasing', async () => {
    const m = await open(world('L3N'))
    await choose(typeSelect(m), 'L3')
    expect(m.store.content?.rails[0]?.busbars[0]?.type).toBe('L3')
    expect(m.store.content?.wires.map((w) => w.id)).toEqual([id(30), id(32), id(33)])
    expect(m.store.undoLabel && t(m.store.undoLabel)).toBe('Змінити тип шини')
    expect(m.ctx.notice.value?.text).toContain(t('editor.removedWires', { n: 1 }))
    expect(m.ctx.notice.value?.text).toContain(t('editor.busbarRephased'))
    m.store.undo()
    expect(m.store.content?.rails[0]?.busbars[0]?.type).toBe('L3N')
    expect(m.store.content?.wires).toHaveLength(4)
  })

  it('L -> LN is not three-phase: no re-phase sentence', async () => {
    const m = await open(world('L'))
    await choose(typeSelect(m), 'LN')
    expect(m.store.content?.rails[0]?.busbars[0]?.type).toBe('LN')
    expect(m.ctx.notice.value?.text ?? '').not.toContain(t('editor.busbarRephased'))
  })

  it('error: an unknown type changes nothing and the select keeps the stored type', async () => {
    const m = await open(world('L3N'))
    await choose(typeSelect(m), 'L2')
    expect(m.store.content?.rails[0]?.busbars[0]?.type).toBe('L3N')
    expect(m.store.canUndo).toBe(false)
    expect(selectValue(typeSelect(m))).toBe('L3N')
  })

  it('an L3 busbar over 2-pole devices shows the warning with the number of devices', async () => {
    const m = await open(world('L3'))
    expect(warning(m).exists()).toBe(true)
    expect(warning(m).text()).toContain(t('props.busbar.neutralUnjoined', { n: 3 }))
  })

  it('error (no warning): L3N, LN, L and an L3 busbar over 1-pole devices show none', async () => {
    for (const [type, poles] of [
      ['L3N', [2, 2, 2]],
      ['LN', [2, 2, 2]],
      ['L', [2, 2, 2]],
      ['L3', [1, 1, 1]],
    ] as const) {
      const m = await open(world(type, [...poles]))
      expect([type, warning(m).exists()]).toEqual([type, false])
      m.wrapper.unmount()
      document.body.innerHTML = ''
    }
  })

  it('changing L3 -> L3N removes the warning; it is not a violation (no error alert)', async () => {
    const m = await open(world('L3'))
    expect(m.wrapper.find('.v-alert.text-error, [role="alert"].v-alert--error').exists()).toBe(
      false,
    )
    await choose(typeSelect(m), 'L3N')
    await nextTick()
    expect(warning(m).exists()).toBe(false)
  })

  it('the 3P hint is shown for the three-phase types only', async () => {
    const three = await open(world('L3N'))
    expect(three.wrapper.find('[data-testid="busbar-rephase-hint"]').exists()).toBe(true)
    three.wrapper.unmount()
    document.body.innerHTML = ''
    const ln = await open(world('LN'))
    expect(ln.wrapper.find('[data-testid="busbar-rephase-hint"]').exists()).toBe(false)
  })

  it('error: the type select is disabled on a read-only panel', async () => {
    const m = await open(world('L3N'), { panel: { deletedAt: '2026-02-01T00:00:00+00:00' } })
    expect(selectDisabled(typeSelect(m))).toBe(true)
  })
})
