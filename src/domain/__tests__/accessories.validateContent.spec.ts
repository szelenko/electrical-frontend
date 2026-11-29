/**
 * Validation of coil devices and accessories: codes, property paths and parameters mirror the backend
 * (PanelContentValidator) and the shared fixture cases.
 */
import { describe, expect, it } from 'vitest'
import type { AccessoryElement, DeviceElement, PanelContent } from '../panelContent'
import { validateContent } from '../validateContent'
import {
  accessory,
  ats,
  busbar,
  coilDevice,
  content,
  cw,
  element,
  id,
  panelWire,
  pole,
  rail,
} from './helpers'

const E = id(20)
const triples = (c: PanelContent) =>
  validateContent(c).map((v) => [v.propertyPath, v.code, v.parameters] as const)
const onRail = (
  elements: Parameters<typeof rail>[3],
  busbars = [] as ReturnType<typeof busbar>[],
) => content({ rails: [rail(10, 24, 150, elements, [], busbars)] })
const withWire = (
  elements: Parameters<typeof rail>[3],
  start: Parameters<typeof pole>,
  end = cw(id(2)),
) =>
  content({
    rails: [rail(10, 24, 150, elements)],
    wires: [panelWire(30, pole(...start), end)],
  })
const coilEnd = (poleIndex: number) => ({
  kind: 'pole' as const,
  elementId: E,
  poleIndex,
  side: 'coil' as const,
})
const P = 'content.rails[0].elements[0]'

describe('device.pole_count_coil', () => {
  it.each([
    [1, 'contactor', 4, 3],
    [1, 'contactor', 0, 3],
    [1, 'impulseRelay', 4, 3],
    [2, 'contactor', 8, 7],
    [2, 'impulseRelay', 0, 7],
  ] as const)('width %i %s with %i poles reports max %i', (width, style, poles, max) => {
    const c = onRail([coilDevice(20, 0, width, poles, { style })])
    expect(triples(c)).toEqual([[`${P}.poles`, 'device.pole_count_coil', { max }]])
  })

  it.each([
    [1, 'contactor', 3],
    [1, 'impulseRelay', 1],
    [2, 'contactor', 7],
    [4, 'impulseRelay', 15],
  ] as const)('accepts width %i %s with %i poles', (width, style, poles) => {
    expect(validateContent(onRail([coilDevice(20, 0, width, poles, { style })]))).toEqual([])
  })

  it('the same 4 poles on 1 module are fine without a coil (breaker, rcbo, switch)', () => {
    for (const style of ['breaker', 'rcbo', 'switch'] as const) {
      expect(validateContent(onRail([element(20, 0, 1, 4, { style })]))).toEqual([])
    }
  })
})

describe('coil endpoints', () => {
  it.each([
    ['A1', 0],
    ['A2', 1],
  ])('accepts %s of a contactor and an impulse relay', (_n, index) => {
    for (const style of ['contactor', 'impulseRelay'] as const) {
      expect(
        validateContent(
          withWire([coilDevice(20, 0, 1, 1, { style })], [E, index, 'coil'] as never),
        ),
      ).toEqual([])
    }
  })

  it('a coil terminal of a breaker is endpoint.terminal_unknown at the endpoint path', () => {
    const c = withWire([element(20, 0, 1, 2)], [E, 0, 'coil'] as never)
    expect(triples(c)).toEqual([['content.wires[0].start', 'endpoint.terminal_unknown', {}]])
  })

  it('the end of a wire is reported at .end', () => {
    const c = content({
      rails: [rail(10, 24, 150, [element(20, 0, 1, 2)])],
      wires: [panelWire(30, cw(id(2)), coilEnd(1))],
    })
    expect(triples(c)).toEqual([['content.wires[0].end', 'endpoint.terminal_unknown', {}]])
  })

  it.each([2, -1, 1.5])(
    'coil index %s of a contactor is value.out_of_range {0,1} at .poleIndex',
    (n) => {
      const c = content({
        rails: [rail(10, 24, 150, [coilDevice(20, 0)])],
        wires: [panelWire(30, cw(id(2)), coilEnd(n))],
      })
      expect(triples(c)).toEqual([
        ['content.wires[0].end.poleIndex', 'value.out_of_range', { min: 0, max: 1 }],
      ])
    },
  )

  it('a pole index beyond the poles of a contactor is still reported on the pole', () => {
    const c = content({
      rails: [rail(10, 24, 150, [coilDevice(20, 0)])],
      wires: [panelWire(30, cw(id(2)), pole(E, 2, 'input'))],
    })
    expect(validateContent(c).map((v) => v.propertyPath)).toEqual([
      'content.wires[0].end.poleIndex',
    ])
  })
})

describe('busbars and coil devices', () => {
  it('an anchor with a coil is busbar.anchor_has_coil on .firstElementId', () => {
    const c = onRail([coilDevice(20, 0), element(21, 1, 1, 2)], [busbar(60, 'L', E, 2)])
    expect(triples(c)).toEqual([
      [`content.rails[0].busbars[0].firstElementId`, 'busbar.anchor_has_coil', {}],
    ])
  })

  it('a covered coil device is busbar.coil_device on .count', () => {
    const c = onRail([element(20, 0, 1, 2), coilDevice(21, 1)], [busbar(60, 'L', E, 2)])
    expect(triples(c)).toEqual([['content.rails[0].busbars[0].count', 'busbar.coil_device', {}]])
  })

  it('a coil device after the covered range is fine', () => {
    const c = onRail(
      [element(20, 0, 1, 2), element(21, 1, 1, 2), coilDevice(22, 2)],
      [busbar(60, 'L', E, 2)],
    )
    expect(validateContent(c)).toEqual([])
  })

  it('an accessory in the covered set is busbar.foreign_item on .count', () => {
    const c = onRail([element(20, 0, 1, 2), accessory(21, 1, 'lamp')], [busbar(60, 'L', E, 2)])
    expect(triples(c)).toEqual([['content.rails[0].busbars[0].count', 'busbar.foreign_item', {}]])
  })

  it('an accessory anchor is busbar.anchor_not_device on .firstElementId', () => {
    const c = onRail([accessory(20, 0, 'lamp'), element(21, 1, 1, 2)], [busbar(60, 'L', E, 2)])
    expect(triples(c)).toEqual([
      ['content.rails[0].busbars[0].firstElementId', 'busbar.anchor_not_device', {}],
    ])
  })
})

describe('accessory fields', () => {
  const bad = (over: object): AccessoryElement =>
    ({ ...accessory(20, 0, 'lamp'), ...over }) as never

  it.each([
    ['a lamp', accessory(20, 0, 'lamp', 1)],
    ['a 3-phase lamp', accessory(20, 0, 'lamp', 3)],
    ['an SPD', accessory(20, 0, 'spd', 1)],
    ['a 3-phase SPD', accessory(20, 0, 'spd', 3)],
    ['a socket', accessory(20, 0, 'socket')],
    ['a 1-module 3-phase SPD', accessory(20, 0, 'spd', 3, 1)],
  ])('accepts %s', (_n, e) => {
    expect(validateContent(onRail([e]))).toEqual([])
  })

  it.each([
    ['unknown type', bad({ accessoryType: 'fuse' }), 'accessoryType', 'accessory.type_required'],
    ['no type', bad({ accessoryType: null }), 'accessoryType', 'accessory.type_required'],
    ['lamp without phases', bad({ phases: null }), 'phases', 'accessory.phases_required'],
    [
      'spd without phases',
      { ...accessory(20, 0, 'spd'), phases: null },
      'phases',
      'accessory.phases_required',
    ],
    ['lamp with 2 phases', bad({ phases: 2 }), 'phases', 'accessory.phases_invalid'],
    [
      'socket with phases',
      { ...accessory(20, 0, 'socket'), phases: 1 },
      'phases',
      'accessory.phases_forbidden',
    ],
    ['on set', bad({ on: true }), 'on', 'accessory.on_forbidden'],
    ['state set', bad({ state: 'A' }), 'state', 'accessory.state_forbidden'],
    ['style set', bad({ style: 'breaker' }), 'style', 'accessory.style_forbidden'],
    ['poles set', bad({ poles: [] }), 'poles', 'accessory.poles_forbidden'],
  ])('%s is %s -> %s', (_n, e, field, code) => {
    expect(triples(onRail([e as AccessoryElement]))).toEqual([[`${P}.${field}`, code, {}]])
  })

  it('error: an accessory type carried by a device or an ATS is forbidden', () => {
    const dev = { ...element(20, 0, 1, 2), accessoryType: 'lamp', phases: 1 } as DeviceElement
    expect(triples(onRail([dev]))).toEqual([
      [`${P}.accessoryType`, 'device.accessory_type_forbidden', {}],
      [`${P}.phases`, 'device.phases_forbidden', {}],
    ])
    const a = { ...ats(20, 0, 2), accessoryType: 'spd', phases: 3 } as never
    expect(triples(onRail([a]))).toEqual([
      [`${P}.accessoryType`, 'ats.accessory_type_forbidden', {}],
    ])
    // ats.phases_forbidden is no longer emitted: a 3-phase ATS is valid, an invalid value is ats.phases_invalid
    const bad = { ...ats(20, 0, 2), phases: 5 } as never
    expect(triples(onRail([bad]))).toEqual([[`${P}.phases`, 'ats.phases_invalid', {}]])
  })

  it('an accessory is subject to the rail fit like any item', () => {
    const c = onRail([accessory(20, 23, 'socket')])
    expect(triples(c)).toEqual([[`${P}.offsetModules`, 'rail.does_not_fit', {}]])
  })
})

describe('accessory endpoints', () => {
  it.each([
    ['lamp', 1, 'input', 0],
    ['lamp', 1, 'input', 3],
    ['lamp', 3, 'input', 1],
    ['lamp', 3, 'input', 2],
    ['spd', 1, 'input', 3],
    ['spd', 1, 'output', 4],
    ['spd', 3, 'input', 2],
    ['socket', null, 'input', 4],
  ] as const)('accepts %s/%s %s role %i', (type, phases, side, role) => {
    const e = accessory(20, 0, type, phases)
    expect(validateContent(withWire([e], [E, role, side]))).toEqual([])
  })

  it.each([
    ['L2 of a 1-phase lamp', accessory(20, 0, 'lamp', 1), 1, 'input'],
    ['L3 of a 1-phase SPD', accessory(20, 0, 'spd', 1), 2, 'input'],
    ['PE on the input of an SPD', accessory(20, 0, 'spd', 1), 4, 'input'],
    ['L on the output of an SPD', accessory(20, 0, 'spd', 1), 0, 'output'],
    ['an output of a socket', accessory(20, 0, 'socket'), 4, 'output'],
    ['an output of a lamp', accessory(20, 0, 'lamp'), 0, 'output'],
    ['role 5', accessory(20, 0, 'socket'), 5, 'input'],
    ['a coil terminal', accessory(20, 0, 'lamp'), 0, 'coil'],
  ] as const)('%s is endpoint.terminal_unknown at the endpoint path', (_n, e, role, side) => {
    const c = withWire([e], [E, role, side] as never)
    expect(triples(c)).toEqual([['content.wires[0].start', 'endpoint.terminal_unknown', {}]])
  })

  it('an accessory without a valid type reports only the element violation, not its wires', () => {
    const e = { ...accessory(20, 0, 'lamp'), accessoryType: 'fuse' } as never
    const codes = validateContent(withWire([e], [E, 0, 'input'])).map((v) => v.code)
    expect(codes).toEqual(['accessory.type_required'])
  })

  it('an accessory with invalid phases reports only the element violation, not its wires', () => {
    const e = { ...accessory(20, 0, 'lamp'), phases: 2 } as never
    const codes = validateContent(withWire([e], [E, 3, 'input'])).map((v) => v.code)
    expect(codes).toEqual(['accessory.phases_invalid'])
  })
})
