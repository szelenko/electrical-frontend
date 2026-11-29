/** The payload of the new device styles and accessories: strict reading and round trip. */
import { describe, expect, it } from 'vitest'
import { accessory, coilDevice, content, element, id, rail } from '@/domain/__tests__/helpers'
import { DEVICE_STYLES } from '@/domain/limits'
import { panelContentJson } from '@/test/http'
import { InvalidPayloadError, contentToPayload, normalizeContent } from '../panels'

type Json = ReturnType<typeof panelContentJson>
const withElement = (e: object): Json => {
  const json = panelContentJson()
  json.rails[0]!.elements = [e as never]
  return json
}
const read = (e: object) => normalizeContent(withElement(e) as never).rails[0]!.elements[0]!
const device = (over: object = {}) => ({
  kind: 'device',
  style: 'breaker',
  id: 'e1',
  offsetModules: 0,
  widthModules: 2,
  label: '',
  marking: '',
  on: true,
  sidesSwapped: false,
  poles: [{ transit: false }],
  state: null,
  accessoryType: null,
  phases: null,
  ...over,
})
const acc = (over: object = {}) => ({
  kind: 'accessory',
  accessoryType: 'lamp',
  phases: 1,
  style: null,
  id: 'e1',
  offsetModules: 0,
  widthModules: 1,
  label: '',
  marking: '',
  on: null,
  sidesSwapped: false,
  poles: null,
  state: null,
  ...over,
})

describe('normalizeContent: styles', () => {
  it.each(DEVICE_STYLES)('accepts the style %s', (style) => {
    expect(read(device({ style }))).toMatchObject({ kind: 'device', style })
  })

  it.each(['fuse', '', null, undefined, 1])('rejects the unknown style %j', (style) => {
    expect(() => read(device({ style }))).toThrow(InvalidPayloadError)
  })
})

describe('normalizeContent: accessories', () => {
  it.each([
    ['spd', 1],
    ['spd', 3],
    ['lamp', 1],
    ['lamp', 3],
    ['socket', null],
  ] as const)('reads %s with phases %s', (accessoryType, phases) => {
    expect(read(acc({ accessoryType, phases }))).toMatchObject({
      kind: 'accessory',
      accessoryType,
      phases,
      style: null,
      on: null,
      poles: null,
      state: null,
    })
  })

  it('an absent phases reads as null', () => {
    const rest = acc({ accessoryType: 'socket' }) as Record<string, unknown>
    delete rest.phases
    expect(read(rest)).toMatchObject({ phases: null })
  })

  it.each(['fuse', '', null, undefined, 2])('rejects the bad accessoryType %j', (accessoryType) => {
    expect(() => read(acc({ accessoryType }))).toThrow(InvalidPayloadError)
  })

  it('rejects an unknown element kind', () => {
    expect(() => read({ ...acc(), kind: 'relay' })).toThrow(InvalidPayloadError)
  })

  it('keeps stray fields as sent so that validateContent can report them', () => {
    expect(read(acc({ on: true, poles: [], style: 'breaker', state: 'A' }))).toMatchObject({
      on: true,
      poles: [],
      style: 'breaker',
      state: 'A',
    })
    expect(read(acc({ phases: 2 }))).toMatchObject({ phases: 2 })
  })

  it('a device that carries an accessoryType keeps it for validateContent', () => {
    expect(read(device({ accessoryType: 'lamp', phases: 3 }))).toMatchObject({
      accessoryType: 'lamp',
      phases: 3,
    })
    expect('accessoryType' in read(device())).toBe(false)
  })
})

describe('contentToPayload round trip', () => {
  const sample = () =>
    content({
      rails: [
        rail(10, 24, 150, [
          coilDevice(20, 0),
          element(21, 1, 2, 2, { style: 'rcbo' }),
          accessory(22, 3, 'spd', 3),
          accessory(23, 7, 'socket'),
          accessory(24, 10, 'lamp', 1, 1, { label: 'HL', marking: 'H1', sidesSwapped: true }),
        ]),
      ],
    })

  it('sends accessoryType and phases of accessories and null for the other kinds', () => {
    const els = contentToPayload(sample()).rails![0]!.elements!
    expect(els.map((e) => [e.kind, e.accessoryType ?? null, e.phases ?? null])).toEqual([
      ['device', null, null],
      ['device', null, null],
      ['accessory', 'spd', 3],
      ['accessory', 'socket', null],
      ['accessory', 'lamp', 1],
    ])
    expect(els[2]).toMatchObject({ style: null, on: null, poles: null, state: null })
  })

  it('reading what was written gives the same content', () => {
    const c = sample()
    expect(normalizeContent(contentToPayload(c))).toEqual(c)
  })

  it('wires on coil terminals keep their side', () => {
    const c = content({
      rails: [rail(10, 24, 150, [coilDevice(20, 0)])],
      wires: [
        {
          id: id(30),
          colour: 'brown',
          crossSection: '2.5',
          start: { kind: 'pole', elementId: id(20), poleIndex: 1, side: 'coil' },
          end: { kind: 'cableWire', cableWireId: id(2) },
          bends: [],
        },
      ],
    })
    expect(normalizeContent(contentToPayload(c)).wires[0]!.start).toEqual({
      kind: 'pole',
      elementId: id(20),
      poleIndex: 1,
      side: 'coil',
    })
  })
})
