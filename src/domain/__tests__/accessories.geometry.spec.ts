/** Geometry of the coil device (A1/A2 slots) and of accessories (role slots per side). */
import { describe, expect, it } from 'vitest'
import {
  computeLayout,
  elementTerminals,
  endpointDirection,
  endpointPoint,
  MODULE,
  terminalSlot,
} from '../geometry'
import type { AccessoryPhases, AccessoryType, Endpoint, PanelElement } from '../panelContent'
import { accessory, coilDevice, content, element, id, rail } from './helpers'

const EID = id(20)
const polePt = (side: 'input' | 'output' | 'coil', poleIndex: number): Endpoint => ({
  kind: 'pole',
  elementId: EID,
  poleIndex,
  side,
})

function layoutOf(e: PanelElement) {
  const c = content({ rails: [rail(10, 24, 150, [e])] })
  const layout = computeLayout(c)
  return { layout, box: layout.elements.get(EID)! }
}
/** The spec formula: pole x of slot `i` of `n` on a box. */
const slotX = (x: number, w: number, i: number, n: number) =>
  x + Math.floor((w * (2 * i + 1) + n) / (2 * n))

describe('coil device slots', () => {
  it('a 1-module contactor with 2 poles has 3 slots per edge: poles take 0 and 1, the coil the last', () => {
    const { layout, box } = layoutOf(coilDevice(20, 0))
    // hand-computed: floor((175·(2i+1) + 3) / 6) = 29, 88, 146
    const xs = [29, 88, 146].map((dx) => box.x + dx)
    expect(endpointPoint(layout, polePt('input', 0))).toEqual({ x: xs[0], y: box.y })
    expect(endpointPoint(layout, polePt('input', 1))).toEqual({ x: xs[1], y: box.y })
    expect(endpointPoint(layout, polePt('coil', 0))).toEqual({ x: xs[2], y: box.y })
    expect(endpointPoint(layout, polePt('output', 0))).toEqual({ x: xs[0], y: box.y + box.h })
    expect(endpointPoint(layout, polePt('output', 1))).toEqual({ x: xs[1], y: box.y + box.h })
    expect(endpointPoint(layout, polePt('coil', 1))).toEqual({ x: xs[2], y: box.y + box.h })
  })

  it('A1 is on the input edge and A2 on the output edge, pole inputs and outputs stay aligned', () => {
    const { layout, box } = layoutOf(coilDevice(20, 0, 2, 3))
    const a1 = endpointPoint(layout, polePt('coil', 0))!
    const a2 = endpointPoint(layout, polePt('coil', 1))!
    expect(a1.y).toBe(box.y)
    expect(a2.y).toBe(box.y + box.h)
    expect(a1.x).toBe(a2.x)
    expect(a1.x).toBe(slotX(box.x, box.w, 3, 4))
    for (let i = 0; i < 3; i++) {
      expect(endpointPoint(layout, polePt('input', i))!.x).toBe(slotX(box.x, box.w, i, 4))
      expect(endpointPoint(layout, polePt('output', i))!.x).toBe(slotX(box.x, box.w, i, 4))
    }
  })

  it('an impulse relay (1 pole) has 2 slots per edge', () => {
    const { layout, box } = layoutOf(coilDevice(20, 0, 1, 1, { style: 'impulseRelay' }))
    expect(endpointPoint(layout, polePt('input', 0))!.x).toBe(box.x + 44)
    expect(endpointPoint(layout, polePt('coil', 0))!.x).toBe(box.x + 131)
  })

  it('sidesSwapped exchanges the edges of the coil and the poles together', () => {
    const { layout, box } = layoutOf(coilDevice(20, 0, 1, 2, { sidesSwapped: true }))
    expect(endpointPoint(layout, polePt('coil', 0))!.y).toBe(box.y + box.h)
    expect(endpointPoint(layout, polePt('coil', 1))!.y).toBe(box.y)
    expect(endpointPoint(layout, polePt('input', 0))!.y).toBe(box.y + box.h)
    expect(endpointDirection(layout, polePt('coil', 0))).toBe('down')
    expect(endpointDirection(layout, polePt('coil', 1))).toBe('up')
  })

  it('directions: A1 leaves upwards, A2 downwards (not swapped)', () => {
    const { layout } = layoutOf(coilDevice(20, 0))
    expect(endpointDirection(layout, polePt('coil', 0))).toBe('up')
    expect(endpointDirection(layout, polePt('coil', 1))).toBe('down')
  })

  it('a device without a coil keeps the old slots (n = poles) and has no coil terminal', () => {
    const { layout, box } = layoutOf(element(20, 0, 1, 2))
    expect(endpointPoint(layout, polePt('input', 0))!.x).toBe(box.x + 44)
    expect(endpointPoint(layout, polePt('input', 1))!.x).toBe(box.x + 131)
    expect(endpointPoint(layout, polePt('coil', 0))).toBeNull()
    expect(endpointDirection(layout, polePt('coil', 0))).toBeNull()
  })

  it.each([
    ['coil index 2', polePt('coil', 2)],
    ['negative coil index', polePt('coil', -1)],
    ['fractional coil index', polePt('coil', 0.5)],
    ['pole 2 of a 2-pole contactor', polePt('input', 2)],
  ])('%s is not a terminal of a contactor', (_n, endpoint) => {
    const { layout } = layoutOf(coilDevice(20, 0))
    expect(endpointPoint(layout, endpoint)).toBeNull()
  })

  it('lists the terminals in drawing order: inputs, outputs, A1, A2', () => {
    const { box } = layoutOf(coilDevice(20, 0))
    expect(elementTerminals(box).map((t) => `${t.side}${t.index}`)).toEqual([
      'input0',
      'input1',
      'output0',
      'output1',
      'coil0',
      'coil1',
    ])
    expect(elementTerminals(box).every((t) => t.slots === 3)).toBe(true)
  })
})

type Case = [
  string,
  AccessoryType,
  AccessoryPhases | null,
  number,
  { input: number[]; output: number[] },
]
const CASES: Case[] = [
  ['spd / 1', 'spd', 1, 2, { input: [0, 3], output: [4] }],
  ['spd / 3', 'spd', 3, 4, { input: [0, 1, 2, 3], output: [4] }],
  ['socket', 'socket', null, 3, { input: [0, 3, 4], output: [] }],
  ['lamp / 1', 'lamp', 1, 1, { input: [0, 3], output: [] }],
  ['lamp / 3', 'lamp', 3, 1, { input: [0, 1, 2, 3], output: [] }],
]

describe('accessory slots', () => {
  it.each(CASES)(
    '%s: terminals take slots 0..n-1 of their side in table order',
    (_n, type, phases, width, roles) => {
      const { layout, box } = layoutOf(accessory(20, 0, type, phases, width))
      expect(box.w).toBe(width * MODULE)
      for (const side of ['input', 'output'] as const) {
        const list = roles[side]
        list.forEach((role, slot) => {
          const p = endpointPoint(layout, polePt(side, role))
          expect(p, `${side} role ${role}`).toEqual({
            x: slotX(box.x, box.w, slot, list.length),
            y: side === 'input' ? box.y : box.y + box.h,
          })
        })
      }
    },
  )

  it.each(CASES)(
    '%s: the terminal list has exactly the table terminals',
    (_n, type, phases, width, roles) => {
      const { box } = layoutOf(accessory(20, 0, type, phases, width))
      expect(elementTerminals(box).map((t) => `${t.side}:${t.index}`)).toEqual([
        ...roles.input.map((r) => `input:${r}`),
        ...roles.output.map((r) => `output:${r}`),
      ])
    },
  )

  it.each(CASES)('%s: sidesSwapped exchanges the edges', (_n, type, phases, width, roles) => {
    const { layout, box } = layoutOf(accessory(20, 0, type, phases, width, { sidesSwapped: true }))
    const first = roles.input[0]!
    expect(endpointPoint(layout, polePt('input', first))!.y).toBe(box.y + box.h)
    expect(endpointDirection(layout, polePt('input', first))).toBe('down')
    for (const role of roles.output) {
      expect(endpointPoint(layout, polePt('output', role))!.y).toBe(box.y)
      expect(endpointDirection(layout, polePt('output', role))).toBe('up')
    }
  })

  it('a 3-phase lamp on one module is dense: 4 slots about 44 u apart', () => {
    const { layout, box } = layoutOf(accessory(20, 0, 'lamp', 3))
    const xs = [0, 1, 2, 3].map((r) => endpointPoint(layout, polePt('input', r))!.x - box.x)
    // hand-computed: floor((175·(2i+1) + 4) / 8)
    expect(xs).toEqual([22, 66, 109, 153])
    expect(elementTerminals(box).every((t) => t.slots === 4)).toBe(true)
  })

  it('the width does not change the roles: a 3-phase SPD on 2 modules keeps 4 input slots', () => {
    const { layout, box } = layoutOf(accessory(20, 0, 'spd', 3, 2))
    expect(endpointPoint(layout, polePt('input', 3))!.x).toBe(slotX(box.x, box.w, 3, 4))
  })

  it.each([
    ['L2 on a 1-phase lamp', accessory(20, 0, 'lamp', 1), polePt('input', 1)],
    ['L3 on a 1-phase SPD', accessory(20, 0, 'spd', 1), polePt('input', 2)],
    ['PE on the input side of an SPD', accessory(20, 0, 'spd', 1), polePt('input', 4)],
    ['L on the output side of an SPD', accessory(20, 0, 'spd', 1), polePt('output', 0)],
    ['any output of a socket', accessory(20, 0, 'socket'), polePt('output', 4)],
    ['any output of a lamp', accessory(20, 0, 'lamp'), polePt('output', 0)],
    ['a coil of an accessory', accessory(20, 0, 'lamp'), polePt('coil', 0)],
    ['role 5', accessory(20, 0, 'socket'), polePt('input', 5)],
    ['role -1', accessory(20, 0, 'socket'), polePt('input', -1)],
  ])('%s is not a terminal', (_n, e, endpoint) => {
    const { layout } = layoutOf(e)
    expect(endpointPoint(layout, endpoint)).toBeNull()
    expect(endpointDirection(layout, endpoint)).toBeNull()
  })

  it('terminalSlot reports slot and slots, null for a missing terminal', () => {
    const { box } = layoutOf(accessory(20, 0, 'socket'))
    expect(terminalSlot(box, 'input', 4)).toEqual({ slot: 2, slots: 3, top: true })
    expect(terminalSlot(box, 'input', 1)).toBeNull()
    expect(terminalSlot(box, 'coil', 0)).toBeNull()
  })
})
