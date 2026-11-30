/** Print mode: energised wires carry the literal casing, the others none; the stripes are literal too. */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  block,
  content,
  cw,
  element,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
  rowBlock,
  term,
} from '@/domain/__tests__/helpers'
import { WIRE_CASING_EXTRA_MM, WIRE_STROKE_MM } from '@/domain/geometry'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { i18n } from '@/i18n'
import { renderSchematicSvg } from '../printSvg'

beforeEach(() => {
  i18n.global.locale.value = 'uk'
})

const CASING = '#3b4658'
const render = (c: ReturnType<typeof content>) => {
  const doc = new DOMParser().parseFromString(
    renderSchematicSvg(c, checkShortCircuits(c)),
    'image/svg+xml',
  )
  return doc
}
const casings = (doc: Document) => [
  ...doc.querySelectorAll(
    `path[stroke="${CASING}"][stroke-opacity="1"][stroke-linejoin="round"][d]`,
  ),
]

// W30: cable -> breaker (energised); W31: breaker out -> block (energised only while on);
// W32: two terminals of a block nobody feeds (never energised).
const panel = (on: boolean) =>
  content({
    inputCables: [inputCable(1, [2])],
    rails: [
      rail(10, 24, 150, [element(20, 0, 2, 1, { on })], [block(40, 12, 1, 2), block(41, 14, 1, 2)]),
    ],
    wires: [
      panelWire(30, cw(id(2)), pole(id(20), 0, 'input')),
      panelWire(31, pole(id(20), 0, 'output'), term(id(40), 0)),
      panelWire(32, term(id(41), 0), term(id(41), 1)),
    ],
  })

describe('print: wire casing', () => {
  it('energised wires get a literal full-opacity casing wider than the wire; others none', () => {
    const paths = casings(render(panel(true)))
    expect(paths).toHaveLength(2)
    for (const p of paths) {
      expect(p.getAttribute('stroke-opacity')).toBe('1')
      expect(p.getAttribute('style')).toBeNull()
      expect(p.getAttribute('class')).toBeNull()
      expect(Number(p.getAttribute('stroke-width'))).toBeCloseTo(
        (WIRE_STROKE_MM['2.5'] + WIRE_CASING_EXTRA_MM) * 10,
      )
    }
  })

  it('a wire behind an off breaker has no casing', () => {
    expect(casings(render(panel(false)))).toHaveLength(1)
  })

  it('no wires: no casing at all', () => {
    const c = content({ rails: [rail(10, 24, 150, [element(20, 0, 2, 1)])] })
    expect(casings(render(c))).toHaveLength(0)
  })
})

describe('print: green-yellow stripes', () => {
  it('rail block and row blocks draw an inset dashed frame, width 12', () => {
    const c = content({
      rails: [rail(10, 24, 150, [], [{ ...block(40, 0, 1, 2), colour: 'green-yellow' }])],
      terminalRow: [{ ...rowBlock(41, 0, 2), colour: 'green-yellow' }],
      bottomTerminalRow: [{ ...rowBlock(42, 0, 2), colour: 'green-yellow' }],
    })
    const stripes = [...render(c).querySelectorAll('rect[stroke="#f2c200"]')]
    expect(stripes).toHaveLength(3)
    for (const s of stripes) {
      expect(s.getAttribute('stroke-width')).toBe('12')
      expect(s.getAttribute('stroke-dasharray')).toBe('30 30')
      expect(s.getAttribute('rx')).toBe('2')
      expect(s.getAttribute('fill')).toBe('none')
      expect(s.getAttribute('class')).toBeNull()
    }
  })
})
