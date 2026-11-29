/** The new shapes in print mode (PDF schematic): rendered, literal attributes only, distinct, labelled. */
import { beforeEach, describe, expect, it } from 'vitest'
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
} from '@/domain/__tests__/helpers'
import type { DeviceStyle, PanelElement } from '@/domain/panelContent'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { i18n } from '@/i18n'
import { renderSchematicSvg } from '../printSvg'

const E = id(20)
beforeEach(() => {
  i18n.global.locale.value = 'uk'
})

const svgOf = (e: PanelElement | null, wires: ReturnType<typeof panelWire>[] = []) => {
  const c = content({
    inputCables: [inputCable(1, [2, 3])],
    rails: [rail(10, 24, 150, e ? [e] : [])],
    wires,
  })
  return renderSchematicSvg(c, checkShortCircuits(c))
}
const doc = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml')
const texts = (svg: string) => [...doc(svg).querySelectorAll('text')].map((t) => t.textContent)
const empty = svgOf(null)

const DEVICES: DeviceStyle[] = ['rcbo', 'switch', 'contactor', 'impulseRelay']
const ACCESSORIES: [string, PanelElement][] = [
  ['spd 1', accessory(20, 0, 'spd', 1)],
  ['spd 3', accessory(20, 0, 'spd', 3)],
  ['socket', accessory(20, 0, 'socket')],
  ['lamp 1', accessory(20, 0, 'lamp', 1)],
  ['lamp 3', accessory(20, 0, 'lamp', 3)],
]

describe('print mode of the new shapes', () => {
  it.each([
    ...DEVICES.map((s) => [s, element(20, 0, 2, 2, { style: s })] as [string, PanelElement]),
    ...ACCESSORIES,
  ])('%s is drawn (more markup than the empty rail) and well-formed', (_n, e) => {
    const svg = svgOf(e)
    expect(svg.length).toBeGreaterThan(empty.length)
    expect(doc(svg).querySelector('parsererror')).toBeNull()
  })

  it.each([
    ...DEVICES.map((s) => [s, element(20, 0, 2, 2, { style: s })] as [string, PanelElement]),
    ...ACCESSORIES,
  ])(
    '%s has no class, style, CSS variable, data- or aria- attribute and a literal palette',
    (_n, e) => {
      const svg = svgOf(e)
      expect(svg).not.toMatch(/\sclass=|\sstyle=|var\(|\sdata-|\saria-|\srole=|\stabindex=/)
      for (const m of svg.matchAll(/\s(?:fill|stroke)="([^"]*)"/g)) {
        expect(m[1], 'colour').toMatch(/^(#[0-9a-fA-F]{3,6}|none)$/)
      }
      for (const m of svg.matchAll(/font-family="([^"]*)"/g)) expect(m[1]).toBe('Noto Sans')
    },
  )

  it('the four new device styles are drawn differently from each other', () => {
    const shapes = DEVICES.map((s) => svgOf(element(20, 0, 2, 2, { style: s })))
    expect(new Set(shapes).size).toBe(DEVICES.length)
  })

  it.each(DEVICES)('the on and off state of a %s print differently', (style) => {
    const on = svgOf(element(20, 0, 2, 2, { style }))
    const off = svgOf(element(20, 0, 2, 2, { style, on: false }))
    expect(on).not.toBe(off)
  })

  it('the terminal captions follow the type and phases', () => {
    expect(texts(svgOf(accessory(20, 0, 'lamp', 3)))).toEqual(
      expect.arrayContaining(['L1', 'L2', 'L3', 'N']),
    )
    expect(texts(svgOf(accessory(20, 0, 'lamp', 1)))).not.toContain('L2')
    expect(texts(svgOf(accessory(20, 0, 'socket')))).toEqual(
      expect.arrayContaining(['L', 'N', 'PE']),
    )
    expect(texts(svgOf(accessory(20, 0, 'spd', 1)))).toEqual(
      expect.arrayContaining(['L', 'N', 'PE']),
    )
  })

  it('the label and marking of an accessory are printed', () => {
    const t = texts(svgOf(accessory(20, 0, 'lamp', 1, 1, { label: 'HL1', marking: 'H1' })))
    expect(t).toEqual(expect.arrayContaining(['HL1', 'H1']))
  })

  it('a wire to a coil terminal and to an accessory terminal is drawn from that terminal', () => {
    const coilWire = panelWire(30, cw(id(2)), {
      kind: 'pole',
      elementId: E,
      poleIndex: 0,
      side: 'coil',
    })
    const withWire = svgOf(coilDevice(20, 0), [coilWire])
    expect(withWire.length).toBeGreaterThan(svgOf(coilDevice(20, 0)).length)
    const lampWire = panelWire(31, cw(id(2)), pole(E, 3, 'input'))
    expect(svgOf(accessory(20, 0, 'lamp'), [lampWire]).length).toBeGreaterThan(
      svgOf(accessory(20, 0, 'lamp')).length,
    )
  })

  it('error path: a wire to a terminal the element lacks is not drawn (no crash)', () => {
    const bad = panelWire(30, cw(id(2)), { kind: 'pole', elementId: E, poleIndex: 0, side: 'coil' })
    const svg = svgOf(element(20, 0, 2, 2), [bad])
    expect(svg).toBe(svgOf(element(20, 0, 2, 2)))
  })

  it('print mode has no toggle zones or terminal hit circles', () => {
    const svg = svgOf(coilDevice(20, 0))
    expect(svg).not.toContain('toggle')
    expect(doc(svg).querySelectorAll('circle[r="25"], circle[r="38"]')).toHaveLength(0)
  })
})
