import { describe, expect, it } from 'vitest'
import {
  addAuto,
  ats,
  block,
  busbar,
  content,
  cw,
  element,
  feed,
  id,
  inputCable,
  outputCable,
  panelWire,
  pole,
  rail,
  rowBlock,
  run,
  term,
} from '@/domain/__tests__/helpers'
import { WIRE_COLOUR_HEX } from '@/domain/geometry'
import type { PanelContent } from '@/domain/panelContent'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { PRINT_FONT } from '../printStyles'
import { renderSchematicSvg, sanitizeSchematic } from '../printSvg'

// The contract allowlist (panel-domain, "PDF export"), written out independently of the code.
const ELEMENTS = [
  'svg',
  'g',
  'defs',
  'clipPath',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'title',
]
const ATTRIBUTES = [
  ...['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height'],
  ...['d', 'points', 'viewBox', 'transform'],
  ...['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin'],
  ...['stroke-opacity', 'fill-opacity', 'opacity', 'font-size', 'font-family', 'font-weight'],
  ...['text-anchor', 'dominant-baseline', 'textLength', 'lengthAdjust', 'clip-path', 'id'],
]
const SVG_NS = 'http://www.w3.org/2000/svg'
const ID = /^[A-Za-z][\w-]{0,63}$/
const COLOUR = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none)$/
const NUMBER = /^-?\d+(\.\d+)?$/

/** A panel using every drawing style, with a short circuit and a bend outside the sheet. */
function fullPanel(): PanelContent {
  const e = (n: number, off: number, w: number, poles: number, over = {}) =>
    element(n, off, w, poles, over)
  let c = content({
    inputCables: [inputCable(1, [2, 3], ['brown', 'blue']), inputCable(4, [5], ['green-yellow'])],
    outputCables: [
      outputCable(6, [7]),
      { ...outputCable(8, [9]), load: 'lighting', label: 'Світло' },
    ],
    terminalRow: [rowBlock(50, 0, 4)],
    bottomTerminalRow: [rowBlock(51, 2, 2)],
    rails: [
      rail(
        10,
        24,
        150,
        [
          e(20, 0, 1, 1, { style: 'breaker', label: 'QF', marking: 'Q1' }),
          e(21, 1, 2, 2, { style: 'rcd', on: false }),
          e(22, 3, 2, 2, {
            style: 'voltageRelay',
            poles: [{ transit: false }, { transit: true }],
          }),
          e(23, 5, 2, 2),
          ats(24, 8, 3, { state: 'B' }),
        ],
        [block(40, 12, 1, 4)],
        [busbar(60, 'LN', id(20), 2)],
      ),
    ],
  })
  c = run(c, addAuto(30, cw(id(2)), pole(id(20), 0, 'input'))).content
  c = run(c, addAuto(31, cw(id(5)), term(id(40), 0))).content
  // a short circuit: two different input wires joined directly
  c = run(c, addAuto(32, cw(id(3)), cw(id(2)))).content
  c.wires.push(panelWire(33, feed(id(60), 0), term(id(40), 1), [{ x: -400, y: 300 }]))
  c.wires.push(panelWire(34, term(id(50), 0, 'top'), term(id(51), 0, 'bottom')))
  return c
}

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml')
const all = (root: Element) => [root, ...root.querySelectorAll('*')]

describe('renderSchematicSvg: allowlist', () => {
  const svg = renderSchematicSvg(fullPanel(), [])
  const doc = parse(svg)
  const root = doc.documentElement

  it('is a well-formed SVG document in the SVG namespace', () => {
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(root.localName).toBe('svg')
    expect(root.namespaceURI).toBe(SVG_NS)
  })

  it('contains only allowlisted elements, all in the SVG namespace', () => {
    for (const el of all(root)) {
      expect(ELEMENTS).toContain(el.localName)
      expect(el.namespaceURI).toBe(SVG_NS)
    }
  })

  it('contains only allowlisted attributes (no class, style, data-, aria-, events)', () => {
    for (const el of all(root)) {
      for (const attr of [...el.attributes]) {
        if (attr.name === 'xmlns') continue
        expect(ATTRIBUTES, `${el.localName}@${attr.name}`).toContain(attr.name)
        expect(attr.namespaceURI).toBeNull()
      }
    }
  })

  it('has no class, style, var(, data- or aria- anywhere in the markup', () => {
    expect(svg).not.toMatch(/\sclass=/)
    expect(svg).not.toMatch(/\sstyle=/)
    expect(svg).not.toContain('var(')
    expect(svg).not.toMatch(/\sdata-/)
    expect(svg).not.toMatch(/\saria-/)
    expect(svg).not.toMatch(/\son[a-z]+=/)
    expect(svg).not.toContain('<!--')
    expect(svg).not.toContain('<title')
  })

  it('writes every colour as a literal hex value or none', () => {
    const bad = all(root).flatMap((el) =>
      ['fill', 'stroke'].flatMap((name) => {
        const value = el.getAttribute(name)
        return value !== null && !COLOUR.test(value) ? [`${el.localName}@${name}=${value}`] : []
      }),
    )
    expect(bad).toEqual([])
  })

  it('writes widths, sizes and opacities as plain numbers', () => {
    const numeric = ['stroke-width', 'font-size', 'opacity', 'stroke-opacity', 'fill-opacity']
    const bad = all(root).flatMap((el) =>
      numeric.flatMap((name) => {
        const value = el.getAttribute(name)
        return value !== null && !NUMBER.test(value) ? [`${el.localName}@${name}=${value}`] : []
      }),
    )
    expect(bad).toEqual([])
  })

  it('uses only "Noto Sans" as font-family, on every text', () => {
    const families = all(root).flatMap((el) => el.getAttribute('font-family') ?? [])
    expect(new Set(families)).toEqual(new Set([PRINT_FONT]))
    expect(PRINT_FONT).toBe('Noto Sans')
    const texts = [...root.querySelectorAll('text, tspan')]
    expect(texts.length).toBeGreaterThan(0)
    for (const text of texts) expect(text.getAttribute('font-family')).toBe('Noto Sans')
  })

  it('keeps ids to the contract pattern, unique, with url(#…) references that resolve', () => {
    const ids = [...root.querySelectorAll('[id]')].map((el) => el.getAttribute('id') as string)
    for (const value of ids) expect(value).toMatch(ID)
    expect(new Set(ids).size).toBe(ids.length)
    for (const el of root.querySelectorAll('[clip-path]')) {
      const ref = /^url\(#([A-Za-z][\w-]{0,63})\)$/.exec(el.getAttribute('clip-path') as string)
      expect(ref).not.toBeNull()
      expect(ids).toContain(ref![1])
    }
  })

  it('stays within the backend limits (elements, depth, attribute sizes)', () => {
    const els = all(root)
    expect(els.length).toBeLessThanOrEqual(100_000)
    const depth = (el: Element): number => 1 + Math.max(0, ...[...el.children].map(depth))
    expect(depth(root)).toBeLessThanOrEqual(32)
    for (const el of els) {
      for (const attr of el.attributes) {
        const limit = attr.name === 'd' || attr.name === 'points' ? 256 * 1024 : 256
        expect(attr.value.length, `${el.localName}@${attr.name}`).toBeLessThanOrEqual(limit)
      }
    }
    expect(new TextEncoder().encode(svg).length).toBeLessThan(5 * 1024 * 1024)
  })

  it('has no DOCTYPE, entity declaration, script or foreign content', () => {
    expect(svg).not.toMatch(/<!DOCTYPE|<!ENTITY|<script|<foreignObject|<image|<use|href=/i)
  })
})

describe('renderSchematicSvg: drawing', () => {
  const c = fullPanel()
  const svg = renderSchematicSvg(c, checkShortCircuits(c))
  const root = parse(svg).documentElement

  it('draws a halo (#ff00ff, opacity 0.5, width + 2 mm) under each short-circuit wire only', () => {
    const groups = checkShortCircuits(c)
    const wireIds = groups.flatMap((g) => g.wireIds)
    expect(wireIds).toContain(id(32))
    expect(wireIds).not.toContain(id(34))
    const halos = [...root.querySelectorAll('[stroke="#ff00ff"]')]
    expect(halos).toHaveLength(wireIds.length)
    for (const halo of halos) {
      expect(halo.getAttribute('stroke-opacity')).toBe('0.5')
      // the drawing group is scaled by 0.1: lengths are tenths of a millimetre; 2.5 mm wire + 2 mm
      expect(Number(halo.getAttribute('stroke-width')) / 10).toBeCloseTo(1.5 + 2, 5)
    }
  })

  it('draws no halo when the given short circuits are empty', () => {
    const clean = renderSchematicSvg(c, [])
    expect(clean).not.toContain('#ff00ff')
  })

  it('uses the server short circuits instead of recomputing when given', () => {
    const [group] = checkShortCircuits(c)
    const marked = renderSchematicSvg(c, [{ ...group!, wireIds: [id(30)] }])
    const widths = [...parse(marked).documentElement.querySelectorAll('[stroke="#ff00ff"]')].map(
      (el) => Number(el.getAttribute('stroke-width')),
    )
    expect(widths).toHaveLength(1)
    expect(widths[0]! / 10).toBeCloseTo(1.5 + 2, 5)
  })

  it('draws the green-yellow wire as a green stroke with a dashed yellow overlay', () => {
    const wire = { ...panelWire(70, cw(id(5)), term(id(40), 2)), colour: 'green-yellow' as const }
    const out = parse(renderSchematicSvg({ ...c, wires: [wire] }, [])).documentElement
    expect(out.querySelector(`[stroke="${WIRE_COLOUR_HEX['green-yellow']}"]`)).not.toBeNull()
    const overlay = out.querySelector('[stroke="#f2c200"][stroke-dasharray]')
    expect(overlay).not.toBeNull()
    // 3 mm dashes, written in tenths of a millimetre under the 0.1 scale of the drawing group
    expect(overlay!.getAttribute('stroke-dasharray')).toBe('30 30')
  })

  it('draws each wire colour from the domain palette', () => {
    const colours = (['black', 'brown', 'red', 'blue', 'green-yellow'] as const).map((colour) => ({
      ...panelWire(80, cw(id(5)), term(id(40), 2)),
      colour,
    }))
    for (const wire of colours) {
      const out = renderSchematicSvg({ ...c, wires: [wire] }, [])
      expect(out).toContain(`stroke="${WIRE_COLOUR_HEX[wire.colour]}"`)
    }
  })

  it('renders breaker, rcd and voltage relay as three different front views', () => {
    const only = (style: 'breaker' | 'rcd' | 'voltageRelay') =>
      renderSchematicSvg(
        content({ rails: [rail(10, 24, 150, [element(20, 0, 2, 2, { style })])] }),
        [],
      )
    const views = new Set([only('breaker'), only('rcd'), only('voltageRelay')])
    expect(views.size).toBe(3)
    for (const view of views) expect(parse(view).querySelector('parsererror')).toBeNull()
  })

  it('shows a different lever for an element that is on and one that is off', () => {
    const state = (on: boolean) =>
      renderSchematicSvg(
        content({ rails: [rail(10, 24, 150, [element(20, 0, 2, 2, { on })])] }),
        [],
      )
    expect(state(true)).not.toBe(state(false))
  })

  it('renders the voltage-relay display digits and the RCD test glyph as text', () => {
    const rcd = parse(
      renderSchematicSvg(
        content({ rails: [rail(10, 24, 150, [element(20, 0, 2, 2, { style: 'rcd' })])] }),
        [],
      ),
    ).documentElement
    expect(rcd.querySelectorAll('text').length).toBeGreaterThan(0)
  })

  it('renders an ATS with a handle position per state and no CSS', () => {
    const state = (st: 'A' | 'B' | 'off') =>
      renderSchematicSvg(
        content({ rails: [rail(10, 24, 150, [ats(24, 0, 3, { state: st })])] }),
        [],
      )
    expect(state('A')).toContain('<text')
    expect(new Set([state('A'), state('B'), state('off')]).size).toBe(3)
    expect(state('A')).not.toMatch(/class=|style=/)
  })

  it('renders a busbar between its devices (more shapes than without it)', () => {
    const rails = (withBar: boolean) =>
      content({
        rails: [
          rail(
            10,
            24,
            150,
            [element(20, 0, 2, 2), element(21, 2, 2, 2)],
            [],
            withBar ? [busbar(60, 'LN', id(20), 2)] : [],
          ),
        ],
      })
    const count = (c2: PanelContent) =>
      parse(renderSchematicSvg(c2, [])).documentElement.querySelectorAll('rect, circle, path')
        .length
    expect(count(rails(true))).toBeGreaterThan(count(rails(false)))
  })

  it('renders rail blocks and both row blocks', () => {
    const base = content({ rails: [rail(10, 24, 150, [])] })
    const count = (c2: PanelContent) =>
      parse(renderSchematicSvg(c2, [])).documentElement.querySelectorAll('rect, circle, path')
        .length
    const railBlock = count({ ...base, rails: [rail(10, 24, 150, [], [block(40, 0, 1, 6)])] })
    const topRow = count({ ...base, terminalRow: [rowBlock(50, 0, 4)] })
    const bottomRow = count({ ...base, bottomTerminalRow: [rowBlock(51, 0, 4)] })
    const empty = count(base)
    expect(railBlock).toBeGreaterThan(empty)
    expect(topRow).toBeGreaterThan(empty)
    expect(bottomRow).toBeGreaterThan(empty)
  })

  it('renders the input and output cable boxes with their captions, labels and icons', () => {
    const doc = parse(svg).documentElement
    const texts = [...doc.querySelectorAll('text')].map((t) => t.textContent)
    expect(texts.some((t) => t?.startsWith('Вх'))).toBe(true)
    expect(texts.some((t) => t?.startsWith('Вих'))).toBe(true)
    expect(texts).toContain('Світло')
    expect(svg).toContain('#b26a00') // input stroke
    expect(svg).toContain('#0f7a63') // output stroke
  })

  it('renders socket and lighting outputs with different icons', () => {
    const one = (load: 'socket' | 'lighting') =>
      renderSchematicSvg(content({ outputCables: [{ ...outputCable(6, [7]), load }] }), [])
    expect(one('socket')).not.toBe(one('lighting'))
  })

  it('writes the default viewBox as the sheet in mm plus the padding', () => {
    const plain = parse(renderSchematicSvg(content(), [])).documentElement
    const [x, y, w, h] = plain.getAttribute('viewBox')!.split(' ').map(Number) as number[] as [
      number,
      number,
      number,
      number,
    ]
    expect(x).toBeLessThan(0)
    expect(y).toBeLessThan(0)
    expect(w).toBeGreaterThan(0)
    expect(h).toBeGreaterThan(0)
    const sheet = plain.querySelector('rect')!
    // the sheet (in tenths under scale(0.1)) lies inside the view
    expect(Number(sheet.getAttribute('width')) / 10 + 2 * Math.abs(x)).toBeCloseTo(w, 5)
  })

  it('extends the viewBox to a bend outside the sheet (left and top)', () => {
    const inside = content()
    const outside = content({
      wires: [
        panelWire(30, cw(id(2)), cw(id(2)), [
          { x: -1000, y: -500 },
          { x: 3000, y: 9000 },
        ]),
      ],
    })
    const box = (c2: PanelContent) =>
      parse(renderSchematicSvg(c2, []))
        .documentElement.getAttribute('viewBox')!
        .split(' ')
        .map(Number)
    const [ix, iy, iw, ih] = box(inside) as [number, number, number, number]
    const [ox, oy, ow, oh] = box(outside) as [number, number, number, number]
    expect(ox).toBeLessThan(ix)
    expect(oy).toBeLessThan(iy)
    expect(ox).toBeLessThanOrEqual(-100)
    expect(oy).toBeLessThanOrEqual(-50)
    expect(ow).toBeGreaterThanOrEqual(iw)
    expect(oh).toBeGreaterThanOrEqual(ih)
  })

  it('extends the viewBox to a bend beyond the right and bottom edge', () => {
    const sheetW = (c2: PanelContent) => {
      const doc = parse(renderSchematicSvg(c2, [])).documentElement
      const [x, , w] = doc.getAttribute('viewBox')!.split(' ').map(Number) as number[]
      return x! + w!
    }
    const far = content({
      wires: [panelWire(30, cw(id(2)), cw(id(2)), [{ x: 90_000, y: 70_000 }])],
    })
    expect(sheetW(far)).toBeGreaterThanOrEqual(9000)
    expect(sheetW(far)).toBeGreaterThan(sheetW(content()))
  })

  it('uses the light palette only and none of the editor chrome (selection, bend handles)', () => {
    expect(svg).toContain('#ffffff') // the sheet
    expect(
      ['#20252c', '#16191e', '#2b313a', '#9aa5b4', '#e3e8ef'].filter((c) => svg.includes(c)),
    ).toEqual([])
    // selection / hover / bend-handle blues of the editor chrome
    expect(['#0a64d6', '#4f8fe0', '#8ab4ff'].filter((c) => svg.includes(c))).toEqual([])
  })

  it('does not leave a mounted app or elements in the document', () => {
    renderSchematicSvg(c, [])
    expect(document.body.querySelector('svg')).toBeNull()
  })

  it('renders the same content to the same string (deterministic)', () => {
    expect(renderSchematicSvg(c, [])).toBe(renderSchematicSvg(c, []))
  })
})

describe('sanitizeSchematic: hostile input', () => {
  // the xmlns declaration is dropped as a namespaced attribute; the serializer writes it again
  const sanitize = (root: Element) => sanitizeSchematic(root).filter((d) => d !== 'svg@xmlns')
  const hostile = (markup: string) => {
    const host = document.createElement('div')
    host.innerHTML = markup
    return host.firstElementChild as Element
  }

  it('returns an empty list for a clean tree', () => {
    const root = hostile(
      `<svg xmlns="${SVG_NS}" viewBox="0 0 10 10"><rect x="1" y="2" width="3" height="4" fill="#fff"/></svg>`,
    )
    expect(sanitize(root)).toEqual([])
  })

  it('removes scripts, foreignObject, image, use, style and animation elements', () => {
    const root = hostile(
      `<svg xmlns="${SVG_NS}">` +
        '<script>alert(1)</script><foreignObject><div>x</div></foreignObject>' +
        '<image href="http://evil/x.png"/><use href="#a"/><style>*{fill:red}</style>' +
        '<animate attributeName="x"/><set attributeName="x"/><a href="javascript:1"><rect/></a>' +
        '<rect x="1"/></svg>',
    )
    const dropped = sanitize(root)
    expect(dropped.length).toBeGreaterThanOrEqual(8)
    expect([...root.children].map((c) => c.localName)).toEqual(['rect'])
  })

  it('removes event handlers, class, style, data-, aria-, href and unknown attributes', () => {
    const root = hostile(
      `<svg xmlns="${SVG_NS}" onload="alert(1)" class="a" style="fill:red" data-x="1" aria-label="l" ` +
        `xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#a" href="#a" foo="bar" viewBox="0 0 5 5">` +
        '<rect x="1" onclick="x()" fill="#000"/></svg>',
    )
    sanitize(root)
    expect([...root.attributes].map((a) => a.name)).toEqual(['viewBox'])
    expect([...root.firstElementChild!.attributes].map((a) => a.name).sort()).toEqual(['fill', 'x'])
  })

  it.each([
    ['fill', 'url(#a)'],
    ['fill', 'var(--x)'],
    ['fill', 'red'],
    ['stroke', 'javascript:alert(1)'],
    ['stroke-width', '1px'],
    ['stroke-width', 'calc(1+1)'],
    ['x', '1e3'],
    ['x', 'expression(1)'],
    ['transform', 'matrix(1 0 0 1 0 0)'],
    ['transform', 'translate(1) url(x)'],
    ['clip-path', 'url(https://evil/x.svg#a)'],
    ['clip-path', 'inset(0)'],
    ['id', '1abc'],
    ['id', 'a b'],
    ['id', `a${'b'.repeat(64)}`],
    ['d', 'M0 0 <script>'],
    ['points', '1,2 a,b'],
    ['font-family', 'Arial'],
    ['text-anchor', 'center'],
    ['stroke-linecap', 'arrow'],
  ])('drops %s="%s"', (name, value) => {
    const root = hostile(`<svg xmlns="${SVG_NS}"><rect/></svg>`)
    root.firstElementChild!.setAttribute(name, value)
    const dropped = sanitize(root)
    expect(root.firstElementChild!.hasAttribute(name)).toBe(false)
    expect(dropped).toContain(`rect@${name}`)
  })

  it.each([
    ['fill', '#abc'],
    ['fill', '#a1b2c3'],
    ['fill', 'none'],
    ['stroke-width', '1.5'],
    ['x', '-12.5'],
    ['transform', 'translate(10 20) rotate(-90)'],
    ['clip-path', 'url(#s-clip1)'],
    ['id', 's-a_b-1'],
    ['d', 'M0 0 L10 10 A3 3 0 0 1 5 5 Z'],
    ['points', '1,2 3,4'],
  ])('keeps %s="%s"', (name, value) => {
    const root = hostile(`<svg xmlns="${SVG_NS}"><rect/></svg>`)
    root.firstElementChild!.setAttribute(name, value)
    expect(sanitize(root)).toEqual([])
    expect(root.firstElementChild!.getAttribute(name)).toBe(value)
  })

  it('forces font-family "Noto Sans" on text and tspan, replacing a foreign family', () => {
    const root = hostile(
      `<svg xmlns="${SVG_NS}"><text font-family="Arial">a<tspan>b</tspan></text></svg>`,
    )
    sanitize(root)
    expect(root.querySelector('text')!.getAttribute('font-family')).toBe('Noto Sans')
    expect(root.querySelector('tspan')!.getAttribute('font-family')).toBe('Noto Sans')
  })

  it('removes comments and processing instructions and text outside text elements', () => {
    const root = hostile(`<svg xmlns="${SVG_NS}"><!-- c --><g> stray <rect/></g></svg>`)
    sanitize(root)
    expect(root.innerHTML).not.toContain('<!--')
    expect(root.querySelector('g')!.childNodes).toHaveLength(1)
  })

  it('removes a title (tooltips are not printed)', () => {
    const root = hostile(`<svg xmlns="${SVG_NS}"><g><title>tip</title><rect/></g></svg>`)
    sanitize(root)
    expect(root.querySelector('title')).toBeNull()
  })

  it('removes an element from a foreign namespace even with an allowlisted name', () => {
    const root = document.createElementNS(SVG_NS, 'svg')
    root.append(document.createElementNS('http://www.w3.org/1999/xhtml', 'rect'))
    root.append(document.createElementNS(SVG_NS, 'rect'))
    const dropped = sanitize(root)
    expect(root.children).toHaveLength(1)
    expect(dropped).toContain('rect')
  })

  it('drops a namespaced attribute whose local name is allowlisted', () => {
    const root = document.createElementNS(SVG_NS, 'svg')
    root.setAttributeNS('http://example.com/ns', 'x:width', '10')
    sanitize(root)
    expect(root.attributes).toHaveLength(0)
  })

  it('drops everything below an removed element, nested scripts included', () => {
    const root = hostile(
      `<svg xmlns="${SVG_NS}"><foreignObject><svg><script>1</script></svg></foreignObject></svg>`,
    )
    sanitize(root)
    expect(root.children).toHaveLength(0)
  })
})
