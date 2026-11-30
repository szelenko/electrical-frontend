/** The green-yellow marking is a thin dashed frame inset inside the body (never beyond it). */
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { BlockBox, BusbarBox } from '@/domain/geometry'
import type { TerminalBlock } from '@/domain/panelContent'
import BusbarShape from '../BusbarShape.vue'
import RowBlockShape from '../RowBlockShape.vue'
import TerminalBlockShape from '../TerminalBlockShape.vue'

const block = (colour: TerminalBlock['colour']): TerminalBlock => ({
  id: 'b1',
  offsetModules: 0,
  widthModules: 1,
  terminalCount: 2,
  colour,
  label: '',
})
const blockBox = (w: number, h: number): BlockBox =>
  ({ id: 'b1', railId: null, row: 'top', railIndex: null, x: 100, y: 200, w, h }) as BlockBox
const busBox = (w: number, h: number, colour: BusbarBox['colour']): BusbarBox => ({
  id: 'bb',
  railId: 'r',
  railIndex: 0,
  type: 'L',
  colour,
  x: 100,
  y: 200,
  w,
  h,
  swapped: false,
  feeds: new Map([[0, { x: 130, y: 140 }]]),
  poleLabels: [],
  dir: 'up',
  coveredCount: 2,
})

const mounts = {
  'row block': (w: number, h: number, colour: TerminalBlock['colour'] = 'green-yellow') =>
    mount(RowBlockShape, {
      props: { block: block(colour), box: blockBox(w, h), selected: false, violation: false },
    }),
  'rail block': (w: number, h: number, colour: TerminalBlock['colour'] = 'green-yellow') =>
    mount(TerminalBlockShape, {
      props: { block: block(colour), box: blockBox(w, h), selected: false, violation: false },
    }),
  busbar: (w: number, h: number, colour: BusbarBox['colour'] = 'green-yellow') =>
    mount(BusbarShape, {
      props: {
        layer: 'body',
        box: busBox(w, h, colour),
        selected: false,
        violation: false,
        handle: false,
      },
    }),
}
const INSET = { 'row block': 9, 'rail block': 9, busbar: 8 } as const

describe.each(Object.keys(mounts) as (keyof typeof mounts)[])('%s stripes', (kind) => {
  const inset = INSET[kind]

  it('is a rect inset on every side with rx 2', () => {
    const r = mounts[kind](350, 250).get('.stripes')
    expect(r.attributes()).toMatchObject({
      x: String(100 + inset),
      y: String(200 + inset),
      width: String(350 - 2 * inset),
      height: String(250 - 2 * inset),
      rx: '2',
    })
  })

  it.each([
    [2 * inset - 4, 250],
    [350, 2 * inset - 4],
    [3, 3],
  ])('a tiny %i x %i box clamps the size to 0, never negative', (w, h) => {
    const r = mounts[kind](w, h).get('.stripes')
    expect(Number(r.attributes('width'))).toBe(Math.max(0, w - 2 * inset))
    expect(Number(r.attributes('height'))).toBe(Math.max(0, h - 2 * inset))
    expect(Number(r.attributes('width'))).toBeGreaterThanOrEqual(0)
    expect(Number(r.attributes('height'))).toBeGreaterThanOrEqual(0)
  })

  it('is not drawn for a non-green-yellow body', () => {
    expect(
      mounts[kind](350, 250, kind === 'busbar' ? null : 'red')
        .find('.stripes')
        .exists(),
    ).toBe(false)
  })
})
