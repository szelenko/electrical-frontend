/**
 * Print mode of the schematic (PDF export). The on-screen shapes take their colours from CSS
 * (`--schematic-*` custom properties, scoped classes); the PDF schematic must carry every colour,
 * width and font as a literal presentation attribute, so each shape binds the attribute sets below
 * when the print context is provided (see `PrintSchematic.vue`). The values mirror the scoped
 * styles of the shapes, in the light theme.
 */
import { inject, type InjectionKey } from 'vue'
import { computeLayout, viewBounds } from '@/domain/geometry'
import type { PanelContent } from '@/domain/panelContent'
import { SCHEMATIC } from '@/schematicColours'

/** Room around the drawing so the outermost strokes are not clipped (millimetres). */
export const PRINT_PAD_MM = 5

/**
 * The area the PDF schematic occupies, in millimetres: the drawing including bends outside the
 * sheet plus the print padding. The one source of the root `viewBox` and of the size the paper
 * suggestion and the scale text are computed from.
 */
export function printBounds(content: PanelContent): { x: number; y: number; w: number; h: number } {
  const b = viewBounds(computeLayout(content), content.wires)
  return {
    x: b.x / 10 - PRINT_PAD_MM,
    y: b.y / 10 - PRINT_PAD_MM,
    w: b.w / 10 + 2 * PRINT_PAD_MM,
    h: b.h / 10 + 2 * PRINT_PAD_MM,
  }
}

/** The light schematic palette (the PDF is always light, whatever the user's theme). */
export const PRINT_PALETTE = SCHEMATIC.light

/** The only font family the backend sanitizer accepts. */
export const PRINT_FONT = 'Noto Sans'

const P = PRINT_PALETTE
type Attrs = Record<string, string | number>

/** Fixed colours the shapes use besides the theme (lever, stripes, test button, LEDs …). */
const RED = '#c62828'
const GREEN = '#2e9d3a'
const YELLOW = '#f2c200'

const line = (stroke: string, width: number, extra: Attrs = {}): Attrs => ({
  stroke,
  'stroke-width': width,
  ...extra,
})
const box = (fill: string, stroke: string, width: number, extra: Attrs = {}): Attrs => ({
  fill,
  stroke,
  'stroke-width': width,
  ...extra,
})
const text = (fill: string, size: number, weight?: number): Attrs => ({
  fill,
  'font-size': size,
  ...(weight ? { 'font-weight': weight } : {}),
})

/** Attribute sets per drawing role; a function takes the state the screen version gets from a class. */
export const PRINT_STYLES = {
  sheet: box(P['schematic-sheet'], P['schematic-border'], 4),
  rail: box(P['schematic-rail'], P['schematic-rail-edge'], 4),
  groove: line(P['schematic-rail-edge'], 6),
  railLabel: text(P['schematic-muted'], 40),
  rowBand: box(P['schematic-frame'], P['schematic-rail-edge'], 4, {
    'fill-opacity': 0.05,
    'stroke-dasharray': '20 12',
  }),
  rowBandLabel: text(P['schematic-muted'], 36),

  cableBox: (kind: 'input' | 'output'): Attrs =>
    box(
      P[kind === 'input' ? 'schematic-input-fill' : 'schematic-output-fill'],
      P[kind === 'input' ? 'schematic-input' : 'schematic-output'],
      6,
    ),
  cableIcon: (kind: 'input' | 'output'): Attrs => ({
    fill: P[kind === 'input' ? 'schematic-input' : 'schematic-output'],
  }),
  /** Caption and user label of a cable box (the size comes from the fitted text). */
  cableText: { fill: P['schematic-caption'] } as Attrs,
  /** Ring of a cable wire point: the overlay yellow for green-yellow, otherwise the sheet colour. */
  cableDotRing: (greenYellow: boolean): Attrs => ({
    stroke: greenYellow ? YELLOW : P['schematic-sheet'],
  }),

  blockBody: (fill: string): Attrs => box(fill, P['schematic-frame'], 6),
  stripes: box('none', YELLOW, 40, { 'stroke-dasharray': '30 30' }),
  blockBar: line(P['schematic-frame'], 8),
  blockLabel: (size: number): Attrs => text(P['schematic-caption'], size),
  /** The sheet-coloured outline the screen version paints under a block label (`paint-order`). */
  blockLabelHalo: (size: number): Attrs => ({
    fill: P['schematic-sheet'],
    stroke: P['schematic-sheet'],
    'stroke-width': 6,
    'stroke-linejoin': 'round',
    'font-size': size,
  }),

  busbar: (fill: string): Attrs => box(fill, '#5c4306', 4),
  busbarFeed: { stroke: P['schematic-sheet'] } as Attrs,

  terminal: box(P['schematic-sheet'], P['schematic-frame'], 6),

  deviceBody: (on: boolean): Attrs =>
    box(P[on ? 'schematic-device' : 'schematic-device-alt'], P['schematic-frame'], 6),
  strip: { fill: P['schematic-device-alt'] } as Attrs,
  front: box(P['schematic-sheet'], P['schematic-rail'], 4),
  transitMark: { fill: '#e0a100' } as Attrs,
  marking: text(P['schematic-caption'], 36, 600),
  label: text(P['schematic-caption'], 28),
  screwHead: box(P['schematic-part'], P['schematic-part-edge'], 4),
  screwSlot: line(P['schematic-frame'], 6, { 'stroke-linecap': 'round' }),

  slot: box(P['schematic-part'], P['schematic-part-edge'], 4),
  lever: (on: boolean): Attrs => ({ fill: on ? RED : '#2b2f36' }),
  glyph: (size: number): Attrs => text('#ffffff', size, 700),
  glyphDark: (size: number): Attrs => text('#1f2733', size, 700),
  io: (active: boolean): Attrs =>
    text(P[active ? 'schematic-caption' : 'schematic-part-strong'], 30, 700),
  testButton: box(YELLOW, '#8a6d00', 4),

  display: { fill: '#1c1f24' } as Attrs,
  digits: (on: boolean): Attrs => ({ fill: on ? '#ff5a4d' : '#6b2f2c', 'font-weight': 700 }),
  led: (on: boolean): Attrs => ({ fill: on ? GREEN : P['schematic-part-strong'] }),
  button: box(P['schematic-device-alt'], P['schematic-part-edge'], 4),

  atsBody: box(P['schematic-device'], P['schematic-frame'], 6),
  atsCover: { fill: P['schematic-part-strong'] } as Attrs,
  atsGroup: text(P['schematic-caption'], 32, 700),
  atsPos: text(P['schematic-caption'], 34, 700),
  atsHandle: box(RED, '#7f1717', 5),
  atsPointer: line('#ffffff', 14, { 'stroke-linecap': 'round' }),
  atsLed: (on: boolean): Attrs =>
    box(on ? GREEN : P['schematic-part-strong'], P['schematic-frame'], 3),
}

export type PrintStyles = typeof PRINT_STYLES

/** Provided by `PrintSchematic`; shapes read it to switch to literal attributes. */
export const printKey: InjectionKey<PrintStyles> = Symbol('print')

/** The print styles when the shape is drawn for the PDF, otherwise `null` (CSS styling). */
export function usePrint(): PrintStyles | null {
  return inject(printKey, null)
}
