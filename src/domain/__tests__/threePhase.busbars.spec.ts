/**
 * Three-phase busbars (`L3` / `L3N`): the per-device phase assignment by pole count, the valid prefix the
 * counter runs over (stops at a gap, a non-device, or a coil device; a mixed `sidesSwapped` does not stop it), re-phasing on
 * edits, the unjoined-N warning count, the feed names and the drawing geometry. Success + Error.
 */
import { describe, expect, it } from 'vitest'
import {
  busbarCover,
  busbarFeedName,
  busbarPhaseAssignment,
  busbarTypeName,
  coveredPrefix,
  feedLabel,
  unjoinedNeutralCount,
} from '../busbars'
import { BUSBAR_FEED_X, computeLayout, endpointPoint, terminalX } from '../geometry'
import { BUSBAR_FEEDS, BUSBAR_TYPES, isThreePhaseBusbar } from '../limits'
import { removeElement, updateElement } from '../commands'
import type { BusbarType, DeviceElement, PanelElement } from '../panelContent'
import { ats, block, busbar, coilDevice, content, element, feed, id, rail, run } from './helpers'

/** Feed roles: L1 = 0, N = 1, L2 = 2, L3 = 3; null = unjoined. */
const L1 = 0
const N = 1
const L2 = 2
const L3 = 3

/** Devices side by side from offset 0; element `n` has `poles[n]` poles and the minimal width. */
function devices(poles: number[], over: (i: number) => Partial<DeviceElement> = () => ({})) {
  let offset = 0
  return poles.map((p, i) => {
    const width = Math.max(1, Math.ceil(p / 4))
    const e = element(20 + i, offset, width, p, over(i))
    offset += width
    return e
  })
}

function railOf(elements: PanelElement[], type: BusbarType, count = elements.length, blocks = []) {
  return rail(10, 40, 150, elements, blocks, [busbar(60, type, elements[0]!.id, count)])
}

const assignment = (
  poles: number[],
  type: BusbarType,
  over?: (i: number) => Partial<DeviceElement>,
) => {
  const r = railOf(devices(poles, over), type)
  return busbarPhaseAssignment(busbarCover(r, r.busbars[0]!)!, type).map((a) => a.feeds)
}

describe('busbar types and feed tables', () => {
  it('the four types, their feeds in drawing order', () => {
    expect(BUSBAR_TYPES).toEqual(['L', 'LN', 'L3', 'L3N'])
    expect(BUSBAR_FEEDS).toEqual({ L: [0], LN: [0, 1], L3: [0, 2, 3], L3N: [0, 2, 3, 1] })
  })

  it.each([
    ['L', false],
    ['LN', false],
    ['L3', true],
    ['L3N', true],
  ] as const)('%s three-phase = %s', (type, three) => {
    expect(isThreePhaseBusbar(type)).toBe(three)
  })

  it.each([
    ['L', 'L'],
    ['LN', 'L+N'],
    ['L3', '3P'],
    ['L3N', '3P+N'],
  ] as const)('type name of %s is %s', (type, name) => {
    expect(busbarTypeName(type)).toBe(name)
  })

  it.each([
    ['L', 0, 'L'],
    ['LN', 0, 'L'],
    ['LN', 1, 'N'],
    ['L3', 0, 'L1'],
    ['L3N', 0, 'L1'],
    ['L3N', 2, 'L2'],
    ['L3N', 3, 'L3'],
    ['L3N', 1, 'N'],
    [undefined, 0, 'L'],
  ] as const)('feed name of %s role %s is %s', (type, role, name) => {
    expect(busbarFeedName(type, role)).toBe(name)
  })

  it('error: an unknown role has the name ?', () => {
    expect(busbarFeedName('L3N', 7)).toBe('?')
  })

  it.each([
    [0, 'L1'],
    [2, 'L2'],
    [3, 'L3'],
    [1, 'N'],
    [null, '–'],
  ] as const)('pole label of feed %s is %s', (f, text) => {
    expect(feedLabel(f)).toBe(text)
  })
})

describe('busbarPhaseAssignment: the phase counter over the covered devices', () => {
  it.each([
    ['four 1-pole devices cycle L1 L2 L3 L1', [1, 1, 1, 1], [[L1], [L2], [L3], [L1]]],
    [
      'a 2-pole device is phase + N',
      [2, 2, 2],
      [
        [L1, N],
        [L2, N],
        [L3, N],
      ],
    ],
    [
      'a 3-pole device takes three phases and the next device restarts',
      [3, 1],
      [[L1, L2, L3], [L1]],
    ],
    ['a 4-pole device is three phases + N', [4, 1], [[L1, L2, L3, N], [L1]]],
    [
      'a 5-pole device has three phases, no N, the other poles unjoined',
      [5, 1],
      [[L1, L2, L3, null, null], [L1]],
    ],
    [
      'a mixed row keeps counting modulo 3 across the devices',
      [1, 2, 3, 4, 5, 1],
      [[L1], [L2, N], [L3, L1, L2], [L3, L1, L2, N], [L3, L1, L2, null, null], [L3]],
    ],
  ] as const)('L3N: %s', (_name, poles, expected) => {
    expect(assignment([...poles], 'L3N')).toEqual(expected)
  })

  it('L3 leaves the N pole of a 2-pole and a 4-pole device unjoined', () => {
    expect(assignment([2, 4, 2], 'L3')).toEqual([
      [L1, null],
      [L2, L3, L1, null],
      [L2, null],
    ])
  })

  it('an 8-pole device has three phases and the rest unjoined', () => {
    expect(assignment([8], 'L3N')).toEqual([[L1, L2, L3, null, null, null, null, null]])
  })

  it.each(['L', 'LN'] as const)('error: %s has no per-device assignment', (type) => {
    expect(assignment([1, 2, 3], type)).toEqual([])
  })

  it('transit poles count like any pole', () => {
    const feeds = assignment([2, 1], 'L3N', (i) =>
      i === 0 ? { poles: [{ transit: true }, { transit: true }] } : {},
    )
    expect(feeds).toEqual([[L1, N], [L2]])
  })

  it('a device not covered by the count does not take part', () => {
    const els = devices([1, 1, 1])
    const r = railOf(els, 'L3N', 2)
    const out = busbarPhaseAssignment(busbarCover(r, r.busbars[0]!)!, 'L3N')
    expect(out.map((a) => a.device.id)).toEqual([id(20), id(21)])
  })
})

describe('the valid prefix the counter runs over', () => {
  const prefixIds = (r: ReturnType<typeof railOf>, fn = coveredPrefix) =>
    fn(busbarCover(r, r.busbars[0]!)!).map((d) => d.id)

  it('the whole cover when it is valid', () => {
    expect(prefixIds(railOf(devices([1, 1, 1]), 'L3N'))).toEqual([id(20), id(21), id(22)])
  })

  it('a mixed sidesSwapped does not shorten the list', () => {
    const r = railOf(
      devices([1, 1, 1, 1], (i) => ({ sidesSwapped: i === 2 })),
      'L3',
    )
    expect(prefixIds(r)).toEqual([id(20), id(21), id(22), id(23)])
    expect(prefixIds(r, coveredPrefix)).toEqual([id(20), id(21), id(22), id(23)])
    expect(busbarPhaseAssignment(busbarCover(r, r.busbars[0]!)!, 'L3').map((a) => a.feeds)).toEqual(
      [[L1], [L2], [L3], [L1]],
    )
  })

  it('stops before a coil device', () => {
    const els = [element(20, 0, 1, 1), coilDevice(21, 1, 1, 1), element(22, 2, 1, 1)]
    const r = railOf(els, 'L3N')
    expect(prefixIds(r)).toEqual([id(20)])
    expect(prefixIds(r, coveredPrefix)).toEqual([id(20)])
  })

  it('stops at a gap', () => {
    const r = railOf([element(20, 0, 1, 1), element(21, 1, 1, 1), element(22, 3, 1, 1)], 'L3N')
    expect(prefixIds(r)).toEqual([id(20), id(21)])
  })

  it('stops at an ATS or a terminal block in the way', () => {
    const withAts = railOf([element(20, 0, 1, 1), ats(21, 1, 2), element(22, 3, 1, 1)], 'L3N')
    expect(prefixIds(withAts)).toEqual([id(20)])
    const withBlock = rail(
      10,
      40,
      150,
      [element(20, 0, 1, 1), element(22, 2, 1, 1)],
      [block(40, 1, 1, 2)],
      [busbar(60, 'L3N', id(20), 3)],
    )
    expect(prefixIds(withBlock)).toEqual([id(20)])
  })

  it('an anchor that is not a device gives an empty prefix', () => {
    const r = rail(
      10,
      40,
      150,
      [ats(20, 0, 2), element(21, 2, 1, 1)],
      [],
      [busbar(60, 'L3N', id(20), 2)],
    )
    expect(prefixIds(r)).toEqual([])
    expect(busbarPhaseAssignment(busbarCover(r, r.busbars[0]!)!, 'L3N')).toEqual([])
  })
})

describe('unjoinedNeutralCount: the non-blocking warning of an L3 busbar', () => {
  const count = (
    poles: number[],
    type: BusbarType,
    over?: (i: number) => Partial<DeviceElement>,
  ) => {
    const r = railOf(devices(poles, over), type)
    return unjoinedNeutralCount(busbarCover(r, r.busbars[0]!)!, type)
  }

  it.each([
    [[1, 1, 1], 0],
    [[2], 1],
    [[2, 4, 3, 5, 1], 2],
    [[2, 2, 2], 3],
  ] as const)('L3 over poles %j warns for %i devices', (poles, expected) => {
    expect(count([...poles], 'L3')).toBe(expected)
  })

  it.each(['L', 'LN', 'L3N'] as const)('error: %s never warns', (type) => {
    expect(count([2, 4, 2], type)).toBe(0)
  })

  it('a mixed sidesSwapped does not stop the count', () => {
    expect(count([2, 2, 2], 'L3', (i) => ({ sidesSwapped: i === 1 }))).toBe(3)
  })

  it('does not count devices behind a coil device', () => {
    const els = [element(20, 0, 1, 2), coilDevice(21, 1, 1, 1), element(22, 2, 1, 2)]
    const r = railOf(els, 'L3')
    expect(unjoinedNeutralCount(busbarCover(r, r.busbars[0]!)!, 'L3')).toBe(1)
  })
})

describe('re-phasing when the covered devices change', () => {
  const phasesOf = (c: ReturnType<typeof content>) => {
    const r = c.rails[0]!
    return busbarPhaseAssignment(busbarCover(r, r.busbars[0]!)!, r.busbars[0]!.type).map(
      (a) => a.feeds,
    )
  }
  const base = () => content({ rails: [railOf(devices([1, 1, 1]), 'L3N')] })

  it('success: removing the anchor moves the anchor on and the next devices start the cycle again', () => {
    expect(phasesOf(base())).toEqual([[L1], [L2], [L3]])
    const after = run(base(), removeElement(id(20))).content
    expect(after.rails[0]?.busbars[0]).toMatchObject({ firstElementId: id(21), count: 2 })
    expect(phasesOf(after)).toEqual([[L1], [L2]])
  })

  it('error: removing a middle device leaves a gap, so the counter stops before the device behind it', () => {
    const after = run(base(), removeElement(id(21))).content
    expect(phasesOf(after)).toEqual([[L1]])
  })

  it('success: widening the pole count of a device moves the next device on', () => {
    const after = run(base(), updateElement(id(20), { poleCount: 3, widthModules: 1 })).content
    expect(phasesOf(after)).toEqual([[L1, L2, L3], [L1], [L2]])
  })

  it('success: a 2-pole device takes one phase and N, the next device follows', () => {
    const after = run(base(), updateElement(id(20), { poleCount: 2 })).content
    expect(phasesOf(after)).toEqual([[L1, N], [L2], [L3]])
  })

  it('a mixed sidesSwapped does not change the phases of the other devices', () => {
    const c = base()
    const r = c.rails[0]!
    const swapped = {
      ...r,
      elements: r.elements.map((e, i) => (i === 1 ? { ...e, sidesSwapped: true } : e)),
    }
    expect(phasesOf(content({ rails: [swapped] }))).toEqual([[L1], [L2], [L3]])
  })
})

describe('geometry of a three-phase busbar', () => {
  // railsTop 850 + 150 mm -> cy 2350; element top edge 1900, bottom 2800; first item at offset 2 -> x 550
  const make = (
    type: BusbarType,
    poles = [1, 2, 3],
    over?: (i: number) => Partial<DeviceElement>,
  ) => {
    const els = devices(poles, over).map((e) => ({ ...e, offsetModules: e.offsetModules + 2 }))
    return content({ rails: [railOf(els, type)] })
  }

  it.each([
    ['L', { 0: 30 }],
    ['LN', { 0: 30, 1: 90 }],
    ['L3', { 0: 30, 2: 80, 3: 130 }],
    ['L3N', { 0: 30, 2: 80, 3: 130, 1: 180 }],
  ] as const)('feed x offsets of %s', (type, xs) => {
    expect(BUSBAR_FEED_X[type]).toEqual(xs)
  })

  it('L3N feeds sit at x = anchor + 30 + 50 * slot (L1 30, L2 80, L3 130, N 180), above the body', () => {
    const layout = computeLayout(make('L3N'))
    const xs = [L1, L2, L3, N].map((role) => endpointPoint(layout, feed(id(60), role)))
    expect(xs).toEqual([
      { x: 580, y: 1840 },
      { x: 630, y: 1840 },
      { x: 680, y: 1840 },
      { x: 730, y: 1840 },
    ])
    expect([...layout.busbars.get(id(60))!.feeds.keys()]).toEqual([L1, L2, L3, N])
  })

  it('L3 has feeds L1, L2, L3 in drawing order and no feed N', () => {
    const layout = computeLayout(make('L3'))
    expect([...layout.busbars.get(id(60))!.feeds.keys()]).toEqual([L1, L2, L3])
    expect(endpointPoint(layout, feed(id(60), N))).toBeNull()
  })

  it('error: L / LN keep their feeds and have no pole labels', () => {
    const l = computeLayout(make('L')).busbars.get(id(60))!
    const ln = computeLayout(make('LN')).busbars.get(id(60))!
    expect([...l.feeds.keys()]).toEqual([L1])
    expect([...ln.feeds.keys()]).toEqual([L1, N])
    expect(l.poleLabels).toEqual([])
    expect(ln.poleLabels).toEqual([])
  })

  it('a swapped anchor puts the feeds below the body', () => {
    const layout = computeLayout(make('L3N', [1, 1], () => ({ sidesSwapped: true })))
    expect(endpointPoint(layout, feed(id(60), L2))).toEqual({ x: 630, y: 2860 })
  })

  it('pole labels: one per covered pole input in covered order, at the pole input x', () => {
    const layout = computeLayout(make('L3N', [1, 2, 3]))
    const labels = layout.busbars.get(id(60))!.poleLabels
    expect(labels.map((l) => l.text)).toEqual(['L1', 'L2', 'N', 'L3', 'L1', 'L2'])
    // device 0: one pole on a 1-module box at x 550; device 1: two poles on x 725
    expect(labels[0]!.x).toBe(terminalX(550, 1, 0, 1))
    expect(labels[1]!.x).toBe(terminalX(725, 1, 0, 2))
    expect(labels[2]!.x).toBe(terminalX(725, 1, 1, 2))
    expect(labels.map((l) => l.x)).toEqual([...labels.map((l) => l.x)].sort((a, b) => a - b))
  })

  it('an unjoined N on L3 is labelled with a dash', () => {
    const labels = computeLayout(make('L3', [2])).busbars.get(id(60))!.poleLabels
    expect(labels.map((l) => l.text)).toEqual(['L1', '–'])
  })

  it('a mixed sidesSwapped does not remove labels', () => {
    const labels = computeLayout(
      make('L3N', [1, 1, 1], (i) => ({ sidesSwapped: i === 1 })),
    ).busbars.get(id(60))!.poleLabels
    expect(labels.map((l) => l.text)).toEqual(['L1', 'L2', 'L3'])
  })
})
