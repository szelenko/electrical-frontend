/** Texts that describe the new elements and their endpoints (history, short-circuit list, tooltips). */
import { describe, expect, it } from 'vitest'
import { describeElement, describeEndpoint } from '../panelContent'
import { t } from '@/i18n'
import { accessory, coilDevice, content, element, id, rail } from './helpers'

describe('describeElement of an accessory', () => {
  it('always names the type, then the label, modules and phases', () => {
    expect(describeElement(accessory(20, 0, 'spd', 1, 2, { label: 'FV1' }), t)).toBe(
      'ПЗІП FV1, 2 мод., фаз: 1',
    )
  })

  it('without a label it names the type alone; the marking follows in brackets', () => {
    expect(describeElement(accessory(20, 0, 'lamp', 3, 1, { marking: 'H1' }), t)).toBe(
      'Сигнальна лампа (H1), 1 мод., фаз: 3',
    )
  })

  it('a socket has no phases in the text', () => {
    const text = describeElement(accessory(20, 0, 'socket'), t)
    expect(text).toBe('Розетка, 3 мод.')
    expect(text).not.toContain('фаз')
  })
})

describe('describeElement of a device names the style', () => {
  it('RCD, RCBO and switch rows with the same data are distinguishable', () => {
    const rows = (['rcd', 'rcbo', 'switch'] as const).map((style) =>
      describeElement(element(20, 0, 2, 2, { style }), t),
    )
    expect(new Set(rows).size).toBe(3)
    expect(rows).toEqual([
      'ПЗВ, 2 мод., полюсів: 2, увімкнено',
      'АВДТ, 2 мод., полюсів: 2, увімкнено',
      'Рубильник, 2 мод., полюсів: 2, увімкнено',
    ])
  })

  it('a labelled device keeps the style before the label and the marking in brackets', () => {
    expect(
      describeElement(element(20, 0, 2, 2, { style: 'rcbo', label: 'Q1', marking: 'QF1' }), t),
    ).toBe('АВДТ Q1 (QF1), 2 мод., полюсів: 2, увімкнено')
  })
})

describe('describeEndpoint of coil and accessory terminals', () => {
  const c = content({
    rails: [
      rail(10, 24, 150, [
        coilDevice(20, 0, 1, 2, { label: 'KM1' }),
        accessory(21, 2, 'lamp', 3, 1, { label: 'HL1' }),
      ]),
    ],
  })
  const ep = (elementId: string, poleIndex: number, side: 'input' | 'output' | 'coil') =>
    ({ kind: 'pole', elementId, poleIndex, side }) as const

  it.each([
    [0, 'A1'],
    [1, 'A2'],
  ] as const)('coil terminal %i is %s', (index, name) => {
    expect(describeEndpoint(c, ep(id(20), index, 'coil'), t)).toContain(name)
    expect(describeEndpoint(c, ep(id(20), index, 'coil'), t)).toContain('KM1')
  })

  it.each([
    [0, 'L1'],
    [1, 'L2'],
    [2, 'L3'],
    [3, 'N'],
  ])('accessory role %i of a 3-phase lamp is %s', (role, name) => {
    const text = describeEndpoint(c, ep(id(21), role, 'input'), t)
    expect(text).toContain(name)
    expect(text).toContain('HL1')
  })

  it('error: an unknown element id does not throw', () => {
    expect(() => describeEndpoint(c, ep(id(99), 0, 'coil'), t)).not.toThrow()
  })
})
