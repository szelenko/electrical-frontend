import { describe, expect, it } from 'vitest'
import { t } from '@/i18n'
import { buildSummary } from '../panelSummary'
import { busbar, buildWorld, content, id, rail, element, inputCable, outputCable } from './helpers'
import { checkShortCircuits } from '../shortCircuit'

describe('buildSummary', () => {
  it('returns the sections in order: input, output, both rows, rails, wires, short circuits', () => {
    const sections = buildSummary(buildWorld(), [], t)
    expect(sections.map((s) => s.id)).toEqual([
      'input',
      'output',
      'row-top',
      'row-bottom',
      'rails',
      'wires',
      'sc',
    ])
    for (const s of sections) expect(s.heading.length).toBeGreaterThan(0)
  })

  it('has one item per cable, rail and wire, with the cable wires as a headingless group', () => {
    const c = buildWorld()
    const byId = Object.fromEntries(buildSummary(c, [], t).map((s) => [s.id, s]))
    expect(byId.input!.items).toHaveLength(c.inputCables.length)
    expect(byId.output!.items).toHaveLength(c.outputCables.length)
    expect(byId.rails!.items).toHaveLength(c.rails.length)
    expect(byId.wires!.items).toHaveLength(c.wires.length)
    expect(byId.input!.items[0]!.groups[0]).toMatchObject({ heading: null })
    expect(byId.input!.items[0]!.groups[0]!.items).toHaveLength(c.inputCables[0]!.wires.length)
  })

  it('gives a rail devices and terminal-block groups, and a busbar group only when it has busbars', () => {
    const plain = content({ rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])] })
    const withBar = content({
      rails: [
        rail(
          10,
          24,
          150,
          [element(20, 0, 2, 2), element(21, 2, 2, 2)],
          [],
          [busbar(60, 'L', id(20), 2)],
        ),
      ],
    })
    const groups = (c: typeof plain) =>
      buildSummary(c, [], t)
        .find((s) => s.id === 'rails')!
        .items[0]!.groups.map((g) => g.heading)
    expect(groups(plain)).toEqual([t('panels.summary.devices'), t('panels.summary.terminalBlocks')])
    expect(groups(withBar)).toEqual([
      t('panels.summary.devices'),
      t('panels.summary.busbars'),
      t('panels.summary.terminalBlocks'),
    ])
  })

  it('shows the "none" text for empty lists and no alert without short circuits', () => {
    const sections = buildSummary(
      content({ outputCables: [], inputCables: [inputCable(1, [2])] }),
      [],
      t,
    )
    const output = sections.find((s) => s.id === 'output')!
    expect(output.items).toEqual([])
    expect(output.empty).toBe(t('common.none'))
    const sc = sections.find((s) => s.id === 'sc')!
    expect(sc.alert).toBeNull()
    expect(sc.empty).toBe(t('panels.summary.noShortCircuits'))
  })

  it('lists each short circuit and an alert with their count', () => {
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      outputCables: [outputCable(4, [5])],
    })
    const joined = {
      ...c,
      wires: [
        {
          id: id(30),
          colour: 'brown' as const,
          crossSection: '2.5' as const,
          start: { kind: 'cableWire' as const, cableWireId: id(2) },
          end: { kind: 'cableWire' as const, cableWireId: id(3) },
          bends: [],
        },
      ],
    }
    const groups = checkShortCircuits(joined)
    expect(groups).toHaveLength(1)
    const sc = buildSummary(joined, groups, t).find((s) => s.id === 'sc')!
    expect(sc.items).toHaveLength(1)
    expect(sc.alert).toBe(t('panels.summary.foundShortCircuits', { n: 1 }))
  })

  it('is pure: the same input gives the same sections', () => {
    const c = buildWorld()
    expect(buildSummary(c, [], t)).toEqual(buildSummary(c, [], t))
  })
})
