/** Drawing of the three-phase variants: busbar phase labels and feeds, 3-phase ATS captions and terminals, relay indicators. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ats, busbar, content, element, id, rail } from '@/domain/__tests__/helpers'
import type { BusbarType, PanelContent } from '@/domain/panelContent'
import { mountEditor, stubLayout } from './harness'

beforeEach(() => stubLayout())
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

type Mounted = Awaited<ReturnType<typeof mountEditor>>
const texts = (m: Mounted, selector: string) => m.wrapper.findAll(selector).map((e) => e.text())

describe('BusbarShape of a three-phase busbar', () => {
  const world = (type: BusbarType, poles = [1, 2, 3]): PanelContent => {
    let offset = 0
    const els = poles.map((p, i) => {
      const width = Math.max(1, Math.ceil(p / 4))
      const e = element(20 + i, offset, width, p)
      offset += width
      return e
    })
    return content({
      rails: [rail(10, 24, 150, els, [], [busbar(60, type, id(20), poles.length)])],
    })
  }
  const feedRoles = (m: Mounted) =>
    m.wrapper.findAll('[data-ep-kind="busbar"]').map((f) => Number(f.attributes('data-ep-b')))

  it('L3N labels every covered pole input with its phase, in covered order', async () => {
    const m = await mountEditor(world('L3N'))
    expect(texts(m, '[data-testid="busbar-phase"]')).toEqual(['L1', 'L2', 'N', 'L3', 'L1', 'L2'])
  })

  it('L3N has four feeds in drawing order L1, L2, L3, N, each with a label beside it', async () => {
    const m = await mountEditor(world('L3N'))
    expect(feedRoles(m)).toEqual([0, 2, 3, 1])
    const feedLabels = texts(m, 'text.phase:not([data-testid])')
    expect(feedLabels).toEqual(['L1', 'L2', 'L3', 'N'])
  })

  it('L3 has three feeds and shows a dash at the unjoined N pole', async () => {
    const m = await mountEditor(world('L3', [2]))
    expect(feedRoles(m)).toEqual([0, 2, 3])
    expect(texts(m, '[data-testid="busbar-phase"]')).toEqual(['L1', '–'])
  })

  it('error (nothing drawn): L and LN busbars have no phase texts, their feeds are L and L, N', async () => {
    const l = await mountEditor(world('L'))
    expect(texts(l, '[data-testid="busbar-phase"]')).toEqual([])
    expect(texts(l, 'text.phase')).toEqual([])
    expect(feedRoles(l)).toEqual([0])
    document.body.innerHTML = ''
    const ln = await mountEditor(world('LN'))
    expect(texts(ln, 'text.phase')).toEqual([])
    expect(feedRoles(ln)).toEqual([0, 1])
  })

  it('the feed titles use the three-phase names', async () => {
    const m = await mountEditor(world('L3N'))
    const titles = m.wrapper.findAll('[data-ep-kind="busbar"] title').map((e) => e.text())
    expect(titles.join(' ')).toContain('L2')
    expect(titles.join(' ')).toContain('L3')
  })
})

describe('AtsShape of a three-phase ATS', () => {
  const world = (phases: 1 | 3) =>
    content({ rails: [rail(10, 24, 150, [ats(20, 0, phases === 3 ? 4 : 2, { phases })])] })
  const terminals = (m: Mounted) =>
    m.wrapper.findAll(`[data-ep-kind="pole"][data-ep-a="${id(20)}"]`)

  it('draws 8 inputs and 4 outputs with line captions in drawing order', async () => {
    const m = await mountEditor(world(3))
    expect(terminals(m)).toHaveLength(12)
    expect(texts(m, 'text.line-caption')).toEqual([
      ...['L1', 'L2', 'L3', 'N', 'L1', 'L2', 'L3', 'N'],
      ...['L1', 'L2', 'L3', 'N'],
    ])
  })

  it('the 3-phase terminals are addressed by role in drawing order (inputs 0 4 5 1 2 6 7 3)', async () => {
    const m = await mountEditor(world(3))
    const inputs = terminals(m).filter((t) => t.attributes('data-ep-side') === 'input')
    expect(inputs.map((t) => Number(t.attributes('data-ep-b')))).toEqual([0, 4, 5, 1, 2, 6, 7, 3])
  })

  it('error (nothing extra): a 1-phase ATS has 6 terminals and no line captions', async () => {
    const m = await mountEditor(world(1))
    expect(terminals(m)).toHaveLength(6)
    expect(texts(m, 'text.line-caption')).toEqual([])
  })

  it('still shows the source group labels A and B', async () => {
    const m = await mountEditor(world(3))
    expect(m.wrapper.text()).toContain('А')
    expect(m.wrapper.text()).toContain('Б')
  })
})

describe('VoltageRelayShape indicators', () => {
  const leds = async (poles: number, width: number) => {
    const m = await mountEditor(
      content({
        rails: [rail(10, 24, 150, [element(20, 0, width, poles, { style: 'voltageRelay' })])],
      }),
    )
    return m.wrapper.findAll('circle.led')
  }

  it.each([
    [3, 3, 3],
    [4, 4, 3],
  ])('a relay with %i poles on %i modules shows 3 indicators', async (poles, width, count) => {
    expect(await leds(poles, width)).toHaveLength(count)
  })

  it.each([
    [1, 2],
    [2, 2],
  ])('error (single indicator): a relay with %i pole(s) shows one', async (poles, width) => {
    expect(await leds(poles, width)).toHaveLength(1)
  })
})
