/** Value limits, rounding and the dropped-attribute audit of the PDF schematic sanitizer. */
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { checkShortCircuits, shortCircuitWireIds } from '@/domain/shortCircuit'
import { sanitizeSchematic } from '../printSvg'
import PrintSchematic from '../PrintSchematic.vue'
import { fullPrintPanel } from './fullPrintPanel'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Sets one attribute on a `rect` inside an svg, sanitizes, returns what is left and what was dropped. */
function check(name: string, value: string, tag = 'rect') {
  const root = document.createElementNS(SVG_NS, 'svg')
  const el = document.createElementNS(SVG_NS, tag)
  el.setAttribute(name, value)
  root.append(el)
  const dropped = sanitizeSchematic(root)
  return { value: el.getAttribute(name), dropped }
}

describe('dominant-baseline', () => {
  it.each(['auto', 'middle', 'central', 'hanging', 'alphabetic', 'ideographic', 'mathematical'])(
    'keeps %s',
    (v) => {
      expect(check('dominant-baseline', v, 'text').value).toBe(v)
    },
  )
  it.each(['text-top', 'bottom', 'inherit', 'MIDDLE', 'middle; fill:red', ''])(
    'drops "%s" (outside the enum)',
    (v) => {
      const r = check('dominant-baseline', v, 'text')
      expect(r.value).toBeNull()
      expect(r.dropped).toContain('text@dominant-baseline')
    },
  )
})

describe('font-weight', () => {
  it.each(['normal', 'bold', '100', '200', '300', '400', '500', '600', '700', '800', '900'])(
    'keeps %s',
    (v) => {
      expect(check('font-weight', v, 'text').value).toBe(v)
    },
  )
  it.each(['150', '1000', '0', '50', '950', 'bolder', 'lighter', '400.5'])('drops %s', (v) => {
    const r = check('font-weight', v, 'text')
    expect(r.value).toBeNull()
    expect(r.dropped).toContain('text@font-weight')
  })
})

describe('attribute size limits', () => {
  it('keeps a 256-byte attribute and drops one of 257 bytes', () => {
    const list = (bytes: number) =>
      `${'1 '.repeat(Math.floor((bytes - 1) / 2))}${'1'.repeat(bytes % 2 === 0 ? 2 : 1)}`
    expect(list(256)).toHaveLength(256)
    expect(list(257)).toHaveLength(257)
    expect(check('viewBox', list(256)).value).toBe(list(256))
    const over = check('viewBox', list(257))
    expect(over.value).toBeNull()
    expect(over.dropped).toContain('rect@viewBox')
  })

  it('keeps d and points up to 256 KiB and drops them above', () => {
    const limit = 256 * 1024
    const path = (bytes: number) => `M0 0${' L1 1'.repeat(Math.floor((bytes - 4) / 5))}`
    const okPath = path(limit)
    expect(new TextEncoder().encode(okPath).length).toBeLessThanOrEqual(limit)
    expect(new TextEncoder().encode(okPath).length).toBeGreaterThan(limit - 10)
    expect(check('d', okPath, 'path').value).not.toBeNull()
    const bigPath = `${okPath} L1 1 L1 1`
    expect(check('d', bigPath, 'path').value).toBeNull()

    const pts = (bytes: number) =>
      Array.from({ length: Math.floor(bytes / 4) }, () => '1,1').join(' ')
    const okPoints = pts(limit - 8)
    expect(new TextEncoder().encode(okPoints).length).toBeLessThanOrEqual(limit)
    expect(check('points', okPoints, 'polyline').value).not.toBeNull()
    const bigPoints = `${okPoints} ${'1,1 '.repeat(10)}1,1`
    expect(new TextEncoder().encode(bigPoints).length).toBeGreaterThan(limit)
    expect(check('points', bigPoints, 'polyline').value).toBeNull()
  })

  it('does not give d the long limit to other attributes (a 300-byte transform is dropped)', () => {
    const long = `translate(${Array.from({ length: 130 }, () => '1').join(' ')})`
    expect(new TextEncoder().encode(long).length).toBeGreaterThan(256)
    expect(check('transform', long, 'g').value).toBeNull()
  })
})

describe('stroke-dasharray', () => {
  it.each(['0', '0.1', '0 0', '0.1 0.1', '3 3', '30 30', '0, 0.1', '0.1,5'])('keeps "%s"', (v) => {
    expect(check('stroke-dasharray', v).value).toBe(v)
  })
  it.each(['0.09', '0.05', '3 0.09', '0.099 5'])('drops "%s" (a dash under 0.1)', (v) => {
    const r = check('stroke-dasharray', v)
    expect(r.value).toBeNull()
    expect(r.dropped).toContain('rect@stroke-dasharray')
  })
  it('rounds 0.0004 to 0 first (3 decimals), which is a valid dash', () => {
    expect(check('stroke-dasharray', '0.0004').value).toBe('0')
  })
  it('drops a negative and a non-numeric dash', () => {
    expect(check('stroke-dasharray', '-1 2').value).toBeNull()
    expect(check('stroke-dasharray', 'a b').value).toBeNull()
  })
})

describe('number rounding', () => {
  it.each([
    ['x', '12.300000000000001', '12.3'],
    ['x', '0.1234567', '0.123'],
    ['x', '0.9996', '1'],
    ['x', '-0.0004', '0'], // would be "-0"
    ['x', '-0', '0'],
    ['x', '-0.0000001', '0'],
    ['x', '1.5', '1.5'],
    ['x', '10', '10'],
    ['y', '0.1000000001', '0.1'],
    ['stroke-width', '1.8000000000000003', '1.8'],
    ['opacity', '0.30000000000000004', '0.3'],
    ['font-size', '3.5000001', '3.5'],
    ['d', 'M0.30000000000000004 -0.0001 L1.23456 2', 'M0.3 0 L1.235 2'],
    ['points', '0.1234,5.6789 1,2', '0.123,5.679 1,2'],
    ['viewBox', '-5.0004 -5 100.12349 50', '-5 -5 100.123 50'],
    ['transform', 'translate(10.00004 -0.0002) rotate(-90)', 'translate(10 0) rotate(-90)'],
    ['stroke-dasharray', '3.0000000000000004 3', '3 3'],
  ])('%s="%s" is written as "%s"', (name, input, expected) => {
    const tag = name === 'd' ? 'path' : name === 'points' ? 'polyline' : 'rect'
    const r = check(name, input, tag)
    expect(r.value).toBe(expected)
    expect(r.value).not.toMatch(/-0(?![.\d])/)
  })

  it('never writes a "-0" and has at most 3 decimals anywhere in a full render', () => {
    const root = mountFull()
    sanitizeSchematic(root)
    const numeric = [
      'd',
      'points',
      'viewBox',
      'transform',
      'x',
      'y',
      'width',
      'height',
      'stroke-width',
    ]
    for (const el of [root, ...root.querySelectorAll('*')]) {
      for (const name of numeric) {
        const v = el.getAttribute(name)
        if (v === null) continue
        expect(v, `${el.localName}@${name}`).not.toMatch(/(^|[^\d.])-0(?![.\d])/)
        expect(v, `${el.localName}@${name}`).not.toMatch(/\.\d{4,}/)
      }
    }
  })

  it('leaves ids, colours and url(#…) references untouched', () => {
    expect(check('id', 's-12.5').value).toBeNull() // dot is not valid in an id: dropped, not rounded
    expect(check('fill', '#123456').value).toBe('#123456')
    expect(check('clip-path', 'url(#s-c1)').value).toBe('url(#s-c1)')
  })
})

function mountFull(): Element {
  const content = fullPrintPanel()
  const container = document.createElement('div')
  createApp(PrintSchematic, {
    content,
    shortCircuitWires: shortCircuitWireIds(checkShortCircuits(content)),
  }).mount(container)
  return container.firstElementChild as Element
}

describe('what the sanitizer drops from a full panel', () => {
  // Attributes the screen-only markup carries by design (never needed in a printout).
  const INTENDED = ['class', 'style', 'pointer-events', 'xmlns']
  const isIntended = (name: string) =>
    INTENDED.includes(name) || name.startsWith('data-') || name.startsWith('aria-')
  const FORBIDDEN = [
    'fill',
    'stroke',
    'stroke-width',
    'stroke-opacity',
    'fill-opacity',
    'stroke-dasharray',
    'stroke-linecap',
    'stroke-linejoin',
    'opacity',
    'transform',
    'x',
    'y',
    'x1',
    'y1',
    'x2',
    'y2',
    'cx',
    'cy',
    'r',
    'rx',
    'ry',
    'width',
    'height',
    'd',
    'points',
    'viewBox',
    'font-size',
    'font-weight',
    'font-family',
    'text-anchor',
    'dominant-baseline',
    'clip-path',
    'id',
  ]

  const dropped = sanitizeSchematic(mountFull())
  const attributes = dropped.filter((d) => d.includes('@'))
  const names = [...new Set(attributes.map((d) => d.split('@')[1]!))].sort()

  it('drops only intended attributes (class, style, data-*, aria-*, pointer-events, xmlns, …)', () => {
    const unexpected = attributes.filter((d) => !isIntended(d.split('@')[1]!))
    expect(unexpected, `unexpected drops: ${[...new Set(unexpected)].join(', ')}`).toEqual([])
  })

  it('never drops a fill, stroke, transform or geometry attribute', () => {
    expect(names.filter((n) => FORBIDDEN.includes(n))).toEqual([])
  })

  it('does not drop any element (the print markup uses only allowlisted elements)', () => {
    expect(dropped.filter((d) => !d.includes('@'))).toEqual([])
  })

  it('is not vacuous: the screen markup does carry class, data-* and pointer-events', () => {
    expect(names).toEqual(expect.arrayContaining(['class', 'pointer-events', 'xmlns']))
    expect(names.some((n) => n.startsWith('data-'))).toBe(true)
  })
})
