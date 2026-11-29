/** The short-circuit check through `L3` / `L3N` busbars and a three-phase ATS (A / B / off). Success + Error. */
import { describe, expect, it } from 'vitest'
import { checkShortCircuits } from '../shortCircuit'
import type { BusbarType, DeviceElement, PanelElement, PanelWire } from '../panelContent'
import {
  ats,
  busbar,
  coilDevice,
  content,
  cw,
  element,
  feed,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
} from './helpers'

const SRC = [id(2), id(3), id(4), id(5)]
const L1 = 0
const N = 1
const L2 = 2
const L3 = 3

function devices(poles: number[], over: (i: number) => Partial<DeviceElement> = () => ({})) {
  let offset = 0
  return poles.map((p, i) => {
    const width = Math.max(1, Math.ceil(p / 4))
    const e = element(20 + i, offset, width, p, over(i))
    offset += width
    return e
  })
}

function busbarPanel(elements: PanelElement[], type: BusbarType, wires: PanelWire[]) {
  return content({
    inputCables: [inputCable(1, [2, 3, 4, 5])],
    rails: [rail(10, 40, 150, elements, [], [busbar(60, type, elements[0]!.id, elements.length)])],
    wires,
  })
}

const sourcesOf = (c: ReturnType<typeof content>) => checkShortCircuits(c).map((g) => g.sources)

describe('L3 / L3N busbar: feeds join the poles the phase counter assigns', () => {
  const wiresTo = (...pairs: [number, ReturnType<typeof feed> | ReturnType<typeof pole>][]) =>
    pairs.map(([src, end], i) => panelWire(30 + i, cw(SRC[src]!), end))

  it('three sources on L1, L2, L3 and one pole each: no short circuit', () => {
    const c = busbarPanel(
      devices([1, 1, 1]),
      'L3',
      wiresTo([0, feed(id(60), L1)], [1, feed(id(60), L2)], [2, feed(id(60), L3)]),
    )
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('error: the fourth 1-pole device is on L1 again, so a source there shorts with feed L1', () => {
    const c = busbarPanel(
      devices([1, 1, 1, 1]),
      'L3',
      wiresTo([0, feed(id(60), L1)], [1, pole(id(23), 0, 'input')]),
    )
    expect(sourcesOf(c)).toEqual([[SRC[0], SRC[1]]])
  })

  it('a source on the pole of the second device joins feed L2 only', () => {
    const ok = busbarPanel(
      devices([1, 1, 1]),
      'L3',
      wiresTo([0, feed(id(60), L1)], [1, pole(id(21), 0, 'input')]),
    )
    expect(checkShortCircuits(ok)).toEqual([])
    const short = busbarPanel(
      devices([1, 1, 1]),
      'L3',
      wiresTo([0, feed(id(60), L2)], [1, pole(id(21), 0, 'input')]),
    )
    expect(sourcesOf(short)).toEqual([[SRC[0], SRC[1]]])
  })

  it('a 3-pole device joins its three poles to L1 L2 L3 (error: pole 1 shorts with feed L2, not L1)', () => {
    const on = (feedRole: number) =>
      busbarPanel(
        devices([3]).concat(element(21, 1, 1, 1)),
        'L3',
        wiresTo([0, feed(id(60), feedRole)], [1, pole(id(20), 1, 'input')]),
      )
    expect(checkShortCircuits(on(L1))).toEqual([])
    expect(sourcesOf(on(L2))).toEqual([[SRC[0], SRC[1]]])
  })

  it('L3N: the N pole of a 2-pole device is joined to feed N', () => {
    const els = devices([2, 2])
    const c = busbarPanel(els, 'L3N', wiresTo([0, feed(id(60), N)], [1, pole(id(21), 1, 'input')]))
    expect(sourcesOf(c)).toEqual([[SRC[0], SRC[1]]])
  })

  it('error: on L3 the N pole stays unjoined, the same wires are no short circuit', () => {
    const els = devices([2, 2])
    const c = busbarPanel(els, 'L3', wiresTo([0, feed(id(60), L2)], [1, pole(id(21), 1, 'input')]))
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('L3N: the 4th pole of a 4-pole device is N, poles 0-2 are phases', () => {
    const els = devices([4])
    const n = busbarPanel(els, 'L3N', wiresTo([0, feed(id(60), N)], [1, pole(id(20), 3, 'input')]))
    expect(sourcesOf(n)).toEqual([[SRC[0], SRC[1]]])
    const l3 = busbarPanel(
      els,
      'L3N',
      wiresTo([0, feed(id(60), L3)], [1, pole(id(20), 2, 'input')]),
    )
    expect(sourcesOf(l3)).toEqual([[SRC[0], SRC[1]]])
    const none = busbarPanel(
      els,
      'L3N',
      wiresTo([0, feed(id(60), N)], [1, pole(id(20), 2, 'input')]),
    )
    expect(checkShortCircuits(none)).toEqual([])
  })

  it('error: poles above the third of a 5-pole device are never joined', () => {
    const els = devices([5])
    const c = busbarPanel(
      els,
      'L3N',
      wiresTo(
        [0, feed(id(60), L1)],
        [1, feed(id(60), N)],
        [2, pole(id(20), 3, 'input')],
        [3, pole(id(20), 4, 'input')],
      ),
    )
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('the counter continues across devices: a 2-pole then a 1-pole device are on L1 and L2', () => {
    const els = devices([2, 1])
    const hit = busbarPanel(
      els,
      'L3N',
      wiresTo([0, feed(id(60), L2)], [1, pole(id(21), 0, 'input')]),
    )
    expect(sourcesOf(hit)).toEqual([[SRC[0], SRC[1]]])
    const miss = busbarPanel(
      els,
      'L3N',
      wiresTo([0, feed(id(60), L1)], [1, pole(id(21), 0, 'input')]),
    )
    expect(checkShortCircuits(miss)).toEqual([])
  })

  it('a mixed sidesSwapped does not end the counter: the device behind it is still on its phase', () => {
    const c = busbarPanel(
      devices([1, 1, 1], (i) => ({ sidesSwapped: i === 2 })),
      'L3',
      wiresTo([0, feed(id(60), L3)], [1, pole(id(22), 0, 'input')]),
    )
    expect(sourcesOf(c)).toEqual([[SRC[0], SRC[1]]])
  })

  it('a coil device ends the counter', () => {
    const els = [element(20, 0, 1, 1), coilDevice(21, 1, 1, 1), element(22, 2, 1, 1)]
    const c = busbarPanel(els, 'L3', wiresTo([0, feed(id(60), L3)], [1, pole(id(22), 0, 'input')]))
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('an off device does not matter for the busbar join (inputs are joined regardless)', () => {
    const els = devices([1, 1], (i) => ({ on: i === 0 ? false : true }))
    const c = busbarPanel(els, 'L3', wiresTo([0, feed(id(60), L2)], [1, pole(id(21), 0, 'input')]))
    expect(sourcesOf(c)).toEqual([[SRC[0], SRC[1]]])
  })

  it('an L3 busbar is not the old L/LN rule: feed L2 does not touch pole 0 of the first device', () => {
    const c = busbarPanel(
      devices([2, 2]),
      'L3N',
      wiresTo([0, feed(id(60), L2)], [1, pole(id(20), 0, 'input')]),
    )
    expect(checkShortCircuits(c)).toEqual([])
  })
})

describe('three-phase ATS: output i joins input A[i] / B[i]', () => {
  const panel = (state: 'A' | 'B' | 'off', wires: PanelWire[], sidesSwapped = false) =>
    content({
      inputCables: [inputCable(1, [2, 3, 4, 5])],
      rails: [rail(10, 40, 150, [ats(20, 0, 4, { phases: 3, state, sidesSwapped })])],
      wires,
    })

  // source 0 on the A input, source 1 on the B input, source 2 on the output; inputs/outputs by role
  const wires = (inA: number, inB: number, out: number) => [
    panelWire(30, cw(SRC[0]!), pole(id(20), inA, 'input')),
    panelWire(31, cw(SRC[1]!), pole(id(20), inB, 'input')),
    panelWire(32, cw(SRC[2]!), pole(id(20), out, 'output')),
  ]

  it.each([
    ['L1', 0, 2, 0],
    ['N', 1, 3, 1],
    ['L2', 4, 6, 2],
    ['L3', 5, 7, 3],
  ] as const)(
    '%s: state A shorts the output source with A, B with B, off with nothing',
    (_n, inA, inB, out) => {
      expect(sourcesOf(panel('A', wires(inA, inB, out)))).toEqual([[SRC[0], SRC[2]]])
      expect(sourcesOf(panel('B', wires(inA, inB, out)))).toEqual([[SRC[1], SRC[2]]])
      expect(checkShortCircuits(panel('off', wires(inA, inB, out)))).toEqual([])
    },
  )

  it.each(['A', 'B', 'off'] as const)(
    'sources A and B on the same line of the inputs are never joined by the ATS (state %s)',
    (state) => {
      const only = wires(5, 7, 3).slice(0, 2)
      expect(checkShortCircuits(panel(state, only))).toEqual([])
    },
  )

  it('error: an A input is not joined to an output of another line (A N does not reach output L2)', () => {
    expect(checkShortCircuits(panel('A', wires(1, 3, 2)))).toEqual([])
  })

  it('sidesSwapped does not change the result', () => {
    expect(sourcesOf(panel('A', wires(5, 7, 3), true))).toEqual([[SRC[0], SRC[2]]])
  })

  it('a wire between output L3 and the B L3 input joins no second source (no short in state A or B)', () => {
    const w = [
      panelWire(30, cw(SRC[0]!), pole(id(20), 5, 'input')),
      panelWire(31, pole(id(20), 3, 'output'), pole(id(20), 7, 'input')),
    ]
    expect(checkShortCircuits(panel('A', w))).toEqual([])
    expect(checkShortCircuits(panel('B', w))).toEqual([])
  })

  it('a 1-phase ATS is unchanged: output 0 joins input 0 (A) or 2 (B), output 1 joins input 1 or 3', () => {
    const one = (state: 'A' | 'B') =>
      content({
        inputCables: [inputCable(1, [2, 3, 4])],
        rails: [rail(10, 40, 150, [ats(20, 0, 2, { phases: 1, state })])],
        wires: [
          panelWire(30, cw(SRC[0]!), pole(id(20), 1, 'input')),
          panelWire(31, cw(SRC[1]!), pole(id(20), 3, 'input')),
          panelWire(32, cw(SRC[2]!), pole(id(20), 1, 'output')),
        ],
      })
    expect(sourcesOf(one('A'))).toEqual([[SRC[0], SRC[2]]])
    expect(sourcesOf(one('B'))).toEqual([[SRC[1], SRC[2]]])
  })
})
