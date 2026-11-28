/**
 * Renders the saved panel as the schematic SVG string of the PDF export (see `panel-domain`,
 * "PDF export"): `PrintSchematic` is mounted into a detached container, reduced to the elements and
 * attributes the backend sanitizer accepts, serialised and unmounted again.
 */
import { createApp } from 'vue'
import { shortCircuitWireIds } from '@/domain/shortCircuit'
import type { PanelContent, ShortCircuit } from '@/domain/panelContent'
import { PRINT_FONT } from './printStyles'
import PrintSchematic from './PrintSchematic.vue'

const SVG_NS = 'http://www.w3.org/2000/svg'

const ELEMENTS = new Set([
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
])
/** Elements whose character data is kept (the rest only hold other elements). */
const TEXT_ELEMENTS = new Set(['text', 'tspan'])

const NUMBER = /^-?\d+(\.\d+)?$/
/** The limits of `backend/src/Pdf/SvgSanitizer.php`. */
const MAX_ATTRIBUTE_BYTES = 256
const MAX_LONG_ATTRIBUTE_BYTES = 256 * 1024
/** Every dash length must be 0 or at least this (the backend floor). */
const MIN_DASH = 0.1
const FONT_WEIGHTS = new Set([
  'normal',
  'bold',
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
])
const BASELINES = new Set([
  'auto',
  'middle',
  'central',
  'hanging',
  'alphabetic',
  'ideographic',
  'mathematical',
])
const NUMBER_TOKEN = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|-?\.\d+/g
const encoder = new TextEncoder()

/** At most 3 decimals (0.001 mm), no float noise like `12.300000000000001`. */
function roundNumbers(value: string): string {
  return value.replace(NUMBER_TOKEN, (token) => {
    const n = Number(token)
    if (!Number.isFinite(n) || /[eE]/.test(token)) return token // exponents are never produced; leave them to the checks
    const text = String(Number(n.toFixed(3)))
    return text === '-0' ? '0' : text
  })
}
const isDashArray = (v: string) =>
  NUMBER_LIST.test(v) && v.split(/[ ,]+/).every((n) => Number(n) === 0 || Number(n) >= MIN_DASH)
/** Attributes whose numbers are rounded (everything numeric; not ids, colours or `url(#…)`). */
const ROUNDED = new Set([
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
  'transform',
  'stroke-width',
  'stroke-dasharray',
  'stroke-opacity',
  'fill-opacity',
  'opacity',
  'font-size',
  'textLength',
])
const LONG_ATTRIBUTES = new Set(['d', 'points'])
const NUMBER_LIST = /^-?\d+(\.\d+)?([ ,]+-?\d+(\.\d+)?)*$/
const COLOUR = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none)$/
const ID = /^[A-Za-z][\w-]{0,63}$/
/** `translate(…) rotate(…) scale(…)` with numeric arguments only. */
const TRANSFORM = /^((translate|rotate|scale)\(-?[\d.]+([ ,]+-?[\d.]+)*\)\s*)+$/
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]*$/

const isNumber = (v: string) => NUMBER.test(v)
const isColour = (v: string) => COLOUR.test(v)

/** Allowed attributes (no namespace) and the check each value must pass. */
const ATTRIBUTES: Record<string, (value: string) => boolean> = {
  x: isNumber,
  y: isNumber,
  x1: isNumber,
  y1: isNumber,
  x2: isNumber,
  y2: isNumber,
  cx: isNumber,
  cy: isNumber,
  r: isNumber,
  rx: isNumber,
  ry: isNumber,
  width: isNumber,
  height: isNumber,
  d: (v) => PATH_DATA.test(v),
  points: (v) => NUMBER_LIST.test(v),
  viewBox: (v) => NUMBER_LIST.test(v),
  transform: (v) => TRANSFORM.test(v),
  fill: isColour,
  stroke: isColour,
  'stroke-width': isNumber,
  'stroke-dasharray': isDashArray,
  'stroke-linecap': (v) => ['butt', 'round', 'square'].includes(v),
  'stroke-linejoin': (v) => ['miter', 'round', 'bevel'].includes(v),
  'stroke-opacity': isNumber,
  'fill-opacity': isNumber,
  opacity: isNumber,
  'font-size': isNumber,
  'font-family': (v) => v === PRINT_FONT,
  'font-weight': (v) => FONT_WEIGHTS.has(v),
  'text-anchor': (v) => ['start', 'middle', 'end'].includes(v),
  'dominant-baseline': (v) => BASELINES.has(v),
  textLength: isNumber,
  lengthAdjust: (v) => v === 'spacing' || v === 'spacingAndGlyphs',
  'clip-path': (v) => /^url\(#[A-Za-z][\w-]{0,63}\)$/.test(v),
  id: (v) => ID.test(v),
}

const ATTRIBUTE_CHECKS = new Map(Object.entries(ATTRIBUTES))

/**
 * Reduces the rendered tree in place to the allowlist of the contract: unknown elements, comments,
 * `class`/`style`/`data-*`/`aria-*`/event attributes and values that would not pass the backend
 * checks are removed; every text element gets the print font. Returns the names of the dropped
 * attributes and elements (empty for a clean drawing).
 */
export function sanitizeSchematic(root: Element): string[] {
  const dropped: string[] = []
  const walk = (el: Element) => {
    for (const attr of [...el.attributes]) {
      const check = attr.namespaceURI === null ? ATTRIBUTE_CHECKS.get(attr.name) : undefined
      if (check && ROUNDED.has(attr.name)) {
        const rounded = roundNumbers(attr.value)
        if (rounded !== attr.value) attr.value = rounded
      }
      const limit = LONG_ATTRIBUTES.has(attr.name) ? MAX_LONG_ATTRIBUTE_BYTES : MAX_ATTRIBUTE_BYTES
      if (!check || !check(attr.value) || encoder.encode(attr.value).length > limit) {
        el.removeAttributeNode(attr)
        dropped.push(`${el.localName}@${attr.name}`)
      }
    }
    if (el.localName === 'text' || el.localName === 'tspan')
      el.setAttribute('font-family', PRINT_FONT)
    for (const child of [...el.childNodes]) {
      if (child instanceof Element) {
        // a <title> is allowed, but a tooltip means nothing in a printout: left out to save size
        if (child.localName === 'title') el.removeChild(child)
        else if (child.namespaceURI !== SVG_NS || !ELEMENTS.has(child.localName)) {
          dropped.push(child.localName)
          el.removeChild(child)
        } else walk(child)
      } else if (child.nodeType === 3) {
        if (TEXT_ELEMENTS.has(el.localName)) child.textContent = (child.textContent ?? '').trim()
        else el.removeChild(child) // template whitespace between elements
      } else el.removeChild(child) // comments (`v-if` placeholders), processing instructions
    }
  }
  walk(root)
  return dropped
}

/**
 * The SVG of the saved `content` as a string. `shortCircuits` are the server's for that version.
 */
export function renderSchematicSvg(
  content: PanelContent,
  shortCircuits: readonly ShortCircuit[],
): string {
  const container = document.createElement('div')
  const app = createApp(PrintSchematic, {
    content,
    shortCircuitWires: shortCircuitWireIds(shortCircuits),
  })
  try {
    app.mount(container)
    const svg = container.firstElementChild
    if (!svg) throw new Error('The schematic did not render')
    sanitizeSchematic(svg)
    return new XMLSerializer().serializeToString(svg)
  } finally {
    app.unmount()
  }
}
