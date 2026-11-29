/** Busbars and coil devices / accessories: covered-set walk, max count, issues, electrical join. */
import { describe, expect, it } from 'vitest'
import { busbarCover, busbarIssues, maxBusbarCount, railItems } from '../busbars'
import { checkShortCircuits } from '../shortCircuit'
import {
  accessory,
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

const dev = (n: number, offset: number, over = {}) => element(n, offset, 1, 2, over)
const issues = (r: ReturnType<typeof rail>, b = r.busbars[0]!) =>
  busbarIssues(r, b, railItems(r), new Set()).map((i) => [i.field, i.kind, i.code, i.parameters])

describe('busbarCover with a coil device or an accessory', () => {
  it('a contactor in the covered set is reported as coilDevice', () => {
    const r = rail(10, 24, 150, [dev(20, 0), coilDevice(21, 1)])
    expect(busbarCover(r, busbar(60, 'L', id(20), 2))!.issue).toBe('coilDevice')
  })

  it('an impulse relay in the covered set is reported as coilDevice', () => {
    const r = rail(10, 24, 150, [dev(20, 0), coilDevice(21, 1, 1, 1, { style: 'impulseRelay' })])
    expect(busbarCover(r, busbar(60, 'L', id(20), 2))!.issue).toBe('coilDevice')
  })

  it('an accessory in the covered set is reported as notDevice', () => {
    const r = rail(10, 24, 150, [dev(20, 0), accessory(21, 1, 'lamp')])
    expect(busbarCover(r, busbar(60, 'L', id(20), 2))!.issue).toBe('notDevice')
  })

  it('a rcbo and a switch are covered like any device', () => {
    const r = rail(10, 24, 150, [
      element(20, 0, 2, 2, { style: 'rcbo' }),
      element(21, 2, 2, 2, { style: 'switch' }),
    ])
    expect(busbarCover(r, busbar(60, 'L', id(20), 2))!.issue).toBeNull()
  })
})

describe('maxBusbarCount', () => {
  it('is 0 for a coil anchor and for an accessory anchor', () => {
    const r = rail(10, 24, 150, [coilDevice(20, 0), dev(21, 1), accessory(22, 2, 'lamp')])
    expect(maxBusbarCount(r, id(20))).toBe(0)
    expect(maxBusbarCount(r, id(22))).toBe(0)
  })

  it('stops before a coil device and before an accessory', () => {
    const coil = rail(10, 24, 150, [dev(20, 0), dev(21, 1), coilDevice(22, 2), dev(23, 3)])
    expect(maxBusbarCount(coil, id(20))).toBe(2)
    const acc = rail(10, 24, 150, [dev(20, 0), accessory(21, 1, 'lamp'), dev(22, 2)])
    expect(maxBusbarCount(acc, id(20))).toBe(1)
  })
})

describe('busbarIssues', () => {
  it('a valid busbar over a rcbo and a switch has no issues', () => {
    const r = rail(
      10,
      24,
      150,
      [element(20, 0, 2, 2, { style: 'rcbo' }), element(21, 2, 2, 2, { style: 'switch' })],
      [],
      [busbar(60, 'LN', id(20), 2)],
    )
    expect(issues(r)).toEqual([])
  })

  it('a coil anchor: anchor_has_coil on firstElementId, and nothing else', () => {
    const r = rail(10, 24, 150, [coilDevice(20, 0), dev(21, 1)], [], [busbar(60, 'L', id(20), 2)])
    expect(issues(r)).toEqual([['firstElementId', 'anchorCoil', 'busbar.anchor_has_coil', {}]])
  })

  it('a covered coil device: coil_device on count', () => {
    const r = rail(10, 24, 150, [dev(20, 0), coilDevice(21, 1)], [], [busbar(60, 'L', id(20), 2)])
    expect(issues(r)).toEqual([['count', 'coilDevice', 'busbar.coil_device', {}]])
  })

  it('an accessory anchor: anchor_not_device; an accessory in the way: foreign_item', () => {
    const anchor = rail(
      10,
      24,
      150,
      [accessory(20, 0, 'lamp'), dev(21, 1)],
      [],
      [busbar(60, 'L', id(20), 2)],
    )
    expect(issues(anchor)).toEqual([
      ['firstElementId', 'anchorAts', 'busbar.anchor_not_device', {}],
    ])
    const between = rail(
      10,
      24,
      150,
      [dev(20, 0), accessory(21, 1, 'lamp')],
      [],
      [busbar(60, 'L', id(20), 2)],
    )
    expect(issues(between)).toEqual([['count', 'notDevice', 'busbar.foreign_item', {}]])
  })

  it('a device after the coil device is not covered: the walk reports the coil only', () => {
    const r = rail(
      10,
      24,
      150,
      [dev(20, 0), coilDevice(21, 1), dev(22, 2)],
      [],
      [busbar(60, 'L', id(20), 3), busbar(61, 'L', id(22), 2)],
    )
    expect(issues(r, r.busbars[0]!).map((i) => i[2])).toContain('busbar.coil_device')
  })
})

describe('busbar electrics around new devices', () => {
  it('feed L joins the pole 0 inputs of covered rcbo and switch: two sources on them are a short circuit', () => {
    const r = rail(
      10,
      24,
      150,
      [element(20, 0, 2, 2, { style: 'rcbo' }), element(21, 2, 2, 2, { style: 'switch' })],
      [],
      [busbar(60, 'LN', id(20), 2)],
    )
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      rails: [r],
      wires: [
        panelWire(30, cw(id(2)), feed(id(60), 0)),
        panelWire(31, cw(id(3)), pole(id(21), 0, 'input')),
      ],
    })
    expect(checkShortCircuits(c)).toHaveLength(1)
  })

  it('the N feed on pole 1 of the rcbo and L on its pole 0 are separate: no short circuit', () => {
    const r = rail(
      10,
      24,
      150,
      [element(20, 0, 2, 2, { style: 'rcbo' }), element(21, 2, 2, 2, { style: 'switch' })],
      [],
      [busbar(60, 'LN', id(20), 2)],
    )
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      rails: [r],
      wires: [panelWire(30, cw(id(2)), feed(id(60), 0)), panelWire(31, cw(id(3)), feed(id(60), 1))],
    })
    expect(checkShortCircuits(c)).toEqual([])
  })
})
