/** Short-circuit check with coil terminals, accessories and the new device styles. */
import { describe, expect, it } from 'vitest'
import { endpointKey } from '../panelContent'
import type { DeviceStyle } from '../panelContent'
import { checkShortCircuits } from '../shortCircuit'
import {
  accessory,
  coilDevice,
  content,
  cw,
  element,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
} from './helpers'

const src1 = id(2)
const src2 = id(3)
const E = id(20)
const coil = (n: 0 | 1) => ({
  kind: 'pole' as const,
  elementId: E,
  poleIndex: n,
  side: 'coil' as const,
})
const w = (n: number, a: Parameters<typeof panelWire>[1], b: Parameters<typeof panelWire>[2]) =>
  panelWire(n, a, b)
const world = (elements: Parameters<typeof rail>[3], wires: ReturnType<typeof panelWire>[]) =>
  content({
    inputCables: [inputCable(1, [2, 3])],
    rails: [rail(10, 24, 150, elements)],
    wires,
  })

describe('coil terminals conduct nothing', () => {
  it('A1 and A2 on two different sources: no short circuit', () => {
    const c = world([coilDevice(20, 0)], [w(30, cw(src1), coil(0)), w(31, cw(src2), coil(1))])
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('A1 on source 1 while the on contactor pole input is on source 2: no short circuit', () => {
    const c = world(
      [coilDevice(20, 0)],
      [w(30, cw(src1), coil(0)), w(31, cw(src2), pole(E, 0, 'input'))],
    )
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('A1 and A2 are not joined to each other: a wire between them is not a source join', () => {
    const c = world([coilDevice(20, 0)], [w(30, cw(src1), coil(0)), w(31, coil(0), coil(1))])
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('error: two wires from different sources meeting on the same coil terminal ARE a short circuit', () => {
    const c = world([coilDevice(20, 0)], [w(30, cw(src1), coil(0)), w(31, cw(src2), coil(0))])
    const groups = checkShortCircuits(c)
    expect(groups).toHaveLength(1)
    expect(groups[0]!.wireIds).toEqual([id(30), id(31)])
    expect(groups[0]!.terminals.map(endpointKey)).toContain(`p:${E}:0:coil`)
  })
})

describe('contactor, rcbo, switch, impulse relay power contacts', () => {
  const between = (e: ReturnType<typeof element>) =>
    world([e], [w(30, cw(src1), pole(E, 0, 'input')), w(31, pole(E, 0, 'output'), cw(src2))])

  it.each<DeviceStyle>(['contactor', 'impulseRelay', 'rcbo', 'switch'])(
    '%s on between two sources is a short circuit',
    (style) => {
      const e = element(20, 0, 2, 1, { style })
      const groups = checkShortCircuits(between(e))
      expect(groups).toHaveLength(1)
      expect(groups[0]!.sources).toEqual([src1, src2].sort())
      expect(groups[0]!.wireIds).toEqual([id(30), id(31)])
    },
  )

  it.each<DeviceStyle>(['contactor', 'impulseRelay', 'rcbo', 'switch'])(
    '%s off between two sources is not a short circuit',
    (style) => {
      expect(checkShortCircuits(between(element(20, 0, 2, 1, { style, on: false })))).toEqual([])
    },
  )

  it('an off contactor still conducts through a transit pole and not through the other', () => {
    const off = coilDevice(20, 0, 1, 2, {
      on: false,
      poles: [{ transit: true }, { transit: false }],
    })
    const pole0 = world(
      [off],
      [w(30, cw(src1), pole(E, 0, 'input')), w(31, pole(E, 0, 'output'), cw(src2))],
    )
    const pole1 = world(
      [off],
      [w(30, cw(src1), pole(E, 1, 'input')), w(31, pole(E, 1, 'output'), cw(src2))],
    )
    expect(checkShortCircuits(pole0)).toHaveLength(1)
    expect(checkShortCircuits(pole1)).toEqual([])
  })
})

describe('accessory terminals conduct nothing', () => {
  it('a lamp L on source 1 and N on source 2 is not a short circuit', () => {
    const c = world(
      [accessory(20, 0, 'lamp', 1)],
      [w(30, cw(src1), pole(E, 0, 'input')), w(31, cw(src2), pole(E, 3, 'input'))],
    )
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('a 3-phase lamp on three sources is not a short circuit', () => {
    const c = world(
      [accessory(20, 0, 'lamp', 3)],
      [
        w(30, cw(src1), pole(E, 0, 'input')),
        w(31, cw(src2), pole(E, 1, 'input')),
        w(32, cw(id(4)), pole(E, 2, 'input')),
      ],
    )
    c.inputCables = [inputCable(1, [2, 3, 4])]
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('a socket and an SPD (L, N, PE on three sources) are not short circuits', () => {
    const base = (e: ReturnType<typeof accessory>, wires: ReturnType<typeof panelWire>[]) => {
      const c = world([e], wires)
      c.inputCables = [inputCable(1, [2, 3, 4])]
      return c
    }
    expect(
      checkShortCircuits(
        base(accessory(20, 0, 'socket'), [
          w(30, cw(src1), pole(E, 0, 'input')),
          w(31, cw(src2), pole(E, 3, 'input')),
          w(32, cw(id(4)), pole(E, 4, 'input')),
        ]),
      ),
    ).toEqual([])
    expect(
      checkShortCircuits(
        base(accessory(20, 0, 'spd', 1), [
          w(30, cw(src1), pole(E, 0, 'input')),
          w(31, cw(src2), pole(E, 3, 'input')),
          w(32, cw(id(4)), pole(E, 4, 'output')),
        ]),
      ),
    ).toEqual([])
  })

  it('error: a wire bridging L and N of a socket IS a short circuit', () => {
    const c = world(
      [accessory(20, 0, 'socket')],
      [
        w(30, cw(src1), pole(E, 0, 'input')),
        w(31, cw(src2), pole(E, 3, 'input')),
        w(32, pole(E, 0, 'input'), pole(E, 3, 'input')),
      ],
    )
    const groups = checkShortCircuits(c)
    expect(groups).toHaveLength(1)
    expect(groups[0]!.wireIds).toEqual([id(30), id(31), id(32)])
  })

  it('a lamp behind an on breaker: the breaker conducts, the lamp does not join L and N', () => {
    const c = world(
      [element(21, 0, 1, 1), accessory(20, 1, 'lamp', 1)],
      [
        w(30, cw(src1), pole(id(21), 0, 'input')),
        w(31, pole(id(21), 0, 'output'), pole(E, 0, 'input')),
        w(32, cw(src2), pole(E, 3, 'input')),
      ],
    )
    expect(checkShortCircuits(c)).toEqual([])
  })

  it('the same input wire reaching two roles of one lamp is a single source: no short circuit', () => {
    const c = world(
      [accessory(20, 0, 'lamp', 1)],
      [w(30, cw(src1), pole(E, 0, 'input')), w(31, cw(src1), pole(E, 3, 'input'))],
    )
    expect(checkShortCircuits(c)).toEqual([])
  })
})
