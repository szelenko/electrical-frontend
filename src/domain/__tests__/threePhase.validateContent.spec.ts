/** validateContent for the three-phase variants: busbar feed rules, ATS phases and the ATS terminal ranges. */
import { describe, expect, it } from 'vitest'
import type { PanelContent } from '../panelContent'
import { validateContent } from '../validateContent'
import { ats, busbar, content, cw, element, feed, id, panelWire, pole, rail } from './helpers'
import type { BusbarType } from '../panelContent'

const summary = (c: PanelContent) =>
  validateContent(c).map((v) => [v.propertyPath, v.code, v.parameters])

describe('busbar feeds by type', () => {
  const panel = (type: BusbarType, feedIndex: number) =>
    content({
      rails: [
        rail(
          10,
          24,
          150,
          [element(20, 0, 1, 2), element(21, 1, 1, 2)],
          [],
          [busbar(60, type, id(20), 2)],
        ),
      ],
      wires: [panelWire(30, cw(id(2)), feed(id(60), feedIndex))],
    })

  it.each([
    ['L', 0],
    ['LN', 0],
    ['LN', 1],
    ['L3', 0],
    ['L3', 2],
    ['L3', 3],
    ['L3N', 0],
    ['L3N', 1],
    ['L3N', 2],
    ['L3N', 3],
  ] as const)('accepts feed %s/%i', (type, index) => {
    expect(validateContent(panel(type, index))).toEqual([])
  })

  it.each([
    ['L', 1, 0],
    ['L', 2, 0],
    ['LN', 2, 1],
    ['LN', 3, 1],
    ['L3', 4, 3],
    ['L3N', 4, 3],
    ['L3N', -1, 3],
    ['L3', 1.5, 3],
  ] as const)('error: feed %s/%s is value.out_of_range {0, %i}', (type, index, max) => {
    expect(summary(panel(type, index))).toEqual([
      ['content.wires[0].end.feedIndex', 'value.out_of_range', { min: 0, max }],
    ])
  })

  it('error: feed 1 of an L3 busbar is inside the range but unknown (endpoint.feed_unknown)', () => {
    expect(summary(panel('L3', 1))).toEqual([
      ['content.wires[0].end.feedIndex', 'endpoint.feed_unknown', {}],
    ])
  })

  it('the unknown-feed message is the backend one', () => {
    expect(validateContent(panel('L3', 1))[0]?.message).toBe(
      'Refers to a feed this busbar does not have.',
    )
  })

  it('a wire between two feeds of an L3N busbar is allowed in the model (the check reports the short)', () => {
    const c = panel('L3N', 0)
    c.wires = [panelWire(30, feed(id(60), 2), feed(id(60), 3))]
    expect(validateContent(c)).toEqual([])
  })
})

describe('ATS phases', () => {
  const panel = (phases: unknown, wires = [] as ReturnType<typeof panelWire>[]) =>
    content({
      rails: [rail(10, 24, 150, [ats(20, 0, 4, { phases: phases as 1 | 3 })])],
      wires,
    })

  it.each([1, 3])('accepts phases %i', (phases) => {
    expect(validateContent(panel(phases))).toEqual([])
  })

  it.each([0, 2, 4, 5, '3', null])('error: phases %j is ats.phases_invalid only', (phases) => {
    expect(summary(panel(phases))).toEqual([
      ['content.rails[0].elements[0].phases', 'ats.phases_invalid', {}],
    ])
  })

  it('ats.phases_forbidden is no longer emitted for a 3-phase ATS', () => {
    expect(validateContent(panel(3)).map((v) => v.code)).not.toContain('ats.phases_forbidden')
  })
})

describe('ATS terminal ranges by phases', () => {
  const panel = (phases: 1 | 3, side: 'input' | 'output', index: number) =>
    content({
      rails: [rail(10, 24, 150, [ats(20, 0, 4, { phases })])],
      wires: [panelWire(30, cw(id(2)), pole(id(20), index, side))],
    })

  it.each([
    [1, 'input', 3],
    [1, 'output', 1],
    [3, 'input', 7],
    [3, 'output', 3],
    [3, 'input', 4],
    [3, 'output', 2],
  ] as const)('accepts %i-phase %s %i', (phases, side, index) => {
    expect(validateContent(panel(phases, side, index))).toEqual([])
  })

  it.each([
    [1, 'input', 4, 3],
    [1, 'output', 2, 1],
    [3, 'input', 8, 7],
    [3, 'output', 4, 3],
    [3, 'input', -1, 7],
  ] as const)('error: %i-phase %s %i is out of range {0, %i}', (phases, side, index, max) => {
    expect(summary(panel(phases, side, index))).toEqual([
      ['content.wires[0].end.poleIndex', 'value.out_of_range', { min: 0, max }],
    ])
  })
})
