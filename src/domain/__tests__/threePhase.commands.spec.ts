/**
 * Structural edits of the three-phase variants: the busbar type change cascade for every pair of types,
 * the ATS `phases` change (3 -> 1 deletes the wires on the vanished terminals, 1 -> 3 deletes none), the
 * feed default colours and the wire texts. Success + Error. Undo is a reference swap, so the original
 * content must stay untouched by every command.
 */
import { describe, expect, it } from 'vitest'
import { addBusbar, addElement, updateBusbar, updateElement } from '../commands'
import { BUSBAR_FEEDS, BUSBAR_TYPES } from '../limits'
import {
  describeElement,
  describeEndpoint,
  type BusbarType,
  type PanelContent,
} from '../panelContent'
import { FEED_COLOURS, defaultWireColour } from '../wireDefaults'
import { validateContent } from '../validateContent'
import { t } from '@/i18n'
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
  pole,
  rail,
  rejection,
  run,
  term,
} from './helpers'

describe('busbar type change: wires on feed roles the new type lacks are deleted', () => {
  /** A busbar of `type` over 3 devices with a wire on every feed of that type (wire 30 + role to cable wire 2 + role). */
  function world(type: BusbarType): PanelContent {
    let c = content({
      inputCables: [inputCable(1, [2, 3, 4, 5])],
      rails: [
        rail(
          10,
          40,
          150,
          [element(20, 0, 1, 2), element(21, 1, 1, 2), element(22, 2, 1, 2)],
          [],
          [busbar(60, type, id(20), 3)],
        ),
      ],
    })
    for (const role of BUSBAR_FEEDS[type])
      c = run(c, addAuto(30 + role, cw(id(2 + role)), feed(id(60), role))).content
    // a wire on a device pole is never touched
    return run(c, addAuto(40, cw(id(2)), pole(id(20), 0, 'output'))).content
  }

  const pairs = BUSBAR_TYPES.flatMap((from) =>
    BUSBAR_TYPES.filter((to) => to !== from).map((to) => [from, to] as const),
  )

  it.each(pairs)(
    '%s -> %s deletes exactly the wires on the roles the new type lacks',
    (from, to) => {
      const before = world(from)
      const lost = BUSBAR_FEEDS[from].filter((role) => !BUSBAR_FEEDS[to].includes(role))
      const out = run(before, updateBusbar(id(60), { type: to }))
      expect(out.content.rails[0]?.busbars[0]?.type).toBe(to)
      expect(out.removedWires).toBe(lost.length)
      expect(out.content.wires.map((w) => w.id).sort()).toEqual(
        [
          ...BUSBAR_FEEDS[from].filter((r) => !lost.includes(r)).map((r) => id(30 + r)),
          id(40),
        ].sort(),
      )
      expect(validateContent(out.content)).toEqual([])
      // the original is untouched, so undo can swap the reference back
      expect(before.rails[0]?.busbars[0]?.type).toBe(from)
      expect(before.wires).toHaveLength(BUSBAR_FEEDS[from].length + 1)
    },
  )

  it.each([
    ['L3N', 'L3', [1]],
    ['LN', 'L3', [1]],
    ['L3', 'LN', [2, 3]],
    ['L3N', 'LN', [2, 3]],
    ['L3N', 'L', [1, 2, 3]],
    ['L3', 'L', [2, 3]],
  ] as const)('%s -> %s drops feed roles %j (the spec examples)', (from, to, roles) => {
    const out = run(world(from), updateBusbar(id(60), { type: to }))
    const kept = out.content.wires.map((w) => w.id)
    for (const r of roles) expect(kept).not.toContain(id(30 + r))
    expect(kept).toContain(id(30))
  })

  it.each([
    ['L', 'L3'],
    ['L', 'L3N'],
    ['LN', 'L3N'],
    ['L3', 'L3N'],
  ] as const)('%s -> %s (a wider type) deletes nothing', (from, to) => {
    const out = run(world(from), updateBusbar(id(60), { type: to }))
    expect(out.removedWires).toBe(0)
    expect(out.content.wires).toHaveLength(BUSBAR_FEEDS[from].length + 1)
  })

  it('error: an unknown type is rejected and nothing changes', () => {
    const c = world('L3N')
    expect(rejection(updateBusbar(id(60), { type: 'L2' as never })(c))).toBe('invalid')
  })

  it('error: addBusbar rejects an unknown type, accepts L3 and L3N', () => {
    const c = content({ rails: [rail(10, 40, 150, [element(20, 0, 1, 2), element(21, 1, 1, 2)])] })
    expect(
      rejection(addBusbar({ id: id(60), type: 'L2' as never, firstElementId: id(20) })(c)),
    ).toBe('invalid')
    for (const type of ['L3', 'L3N'] as const) {
      const out = run(c, addBusbar({ id: id(60), type, firstElementId: id(20) }))
      expect(out.content.rails[0]?.busbars[0]).toMatchObject({ type, count: 2 })
    }
  })
})

describe('ATS phases change', () => {
  /** A 3-phase ATS (4 modules) with a wire on every input (to a cable wire) and every output (to a rail block). */
  function world(phases: 1 | 3): PanelContent {
    const inputs = phases === 3 ? 8 : 4
    const outputs = phases === 3 ? 4 : 2
    let c = content({
      inputCables: [inputCable(1, [2, 3, 4, 5]), inputCable(6, [7, 8, 9, 10])],
      rails: [rail(80, 40, 150, [ats(20, 0, 4, { phases })], [block(40, 6, 1, 4)])],
    })
    for (let i = 0; i < inputs; i++)
      c = run(c, addAuto(30 + i, cw(id(2 + i + (i > 3 ? 1 : 0))), pole(id(20), i, 'input'))).content
    for (let o = 0; o < outputs; o++)
      c = run(c, addAuto(50 + o, pole(id(20), o, 'output'), term(id(40), o))).content
    return c
  }

  it('success: 3 -> 1 deletes the wires on inputs 4-7 and outputs 2-3 as one command and counts them', () => {
    const before = world(3)
    expect(before.wires).toHaveLength(12)
    const out = run(before, updateElement(id(20), { phases: 1 }))
    expect(out.removedWires).toBe(6)
    expect(out.content.wires.map((w) => w.id).sort()).toEqual(
      [30, 31, 32, 33, 50, 51].map((n) => id(n)).sort(),
    )
    const el = out.content.rails[0]?.elements[0]
    expect(el).toMatchObject({ kind: 'ats', phases: 1, widthModules: 4 })
    expect(validateContent(out.content)).toEqual([])
    // undo = the previous reference, with the ATS and all 12 wires
    expect(before.wires).toHaveLength(12)
    expect(before.rails[0]?.elements[0]).toMatchObject({ phases: 3 })
  })

  it('success: 1 -> 3 deletes nothing and keeps the width', () => {
    const before = world(1)
    const out = run(before, updateElement(id(20), { phases: 3 }))
    expect(out.removedWires).toBe(0)
    expect(out.content.wires).toHaveLength(before.wires.length)
    expect(out.content.rails[0]?.elements[0]).toMatchObject({ phases: 3, widthModules: 4 })
  })

  it('1 -> 3 on a 2-module ATS keeps the width (terminal points move, no widening)', () => {
    const c = content({ rails: [rail(10, 40, 150, [ats(20, 0, 2)])] })
    const out = run(c, updateElement(id(20), { phases: 3 }))
    expect(out.content.rails[0]?.elements[0]).toMatchObject({ phases: 3, widthModules: 2 })
  })

  it('the same phases is a no-op that returns the same content', () => {
    const c = world(3)
    expect(run(c, updateElement(id(20), { phases: 3 })).content).toBe(c)
  })

  it('the wires on the shared first four inputs and the first two outputs survive 3 -> 1', () => {
    const out = run(world(3), updateElement(id(20), { phases: 1 })).content
    const ends = out.wires.flatMap((w) => [w.start, w.end]).filter((e) => e.kind === 'pole')
    expect(
      ends.every((e) => e.kind === 'pole' && e.poleIndex <= (e.side === 'input' ? 3 : 1)),
    ).toBe(true)
  })

  it('error: phases other than 1 or 3 are rejected', () => {
    expect(rejection(updateElement(id(20), { phases: 2 as never })(world(3)))).toBe('invalid')
  })

  it('error: phases on a device is rejected', () => {
    const c = content({ rails: [rail(10, 40, 150, [element(20, 0, 1, 1)])] })
    expect(rejection(updateElement(id(20), { phases: 3 })(c))).toBe('invalid')
  })

  it('addElement accepts a 3-phase ATS and rejects invalid phases', () => {
    const c = content({ rails: [rail(10, 40, 150, [])] })
    const out = run(c, addElement(id(10), ats(20, 0, 4, { phases: 3 })))
    expect(out.content.rails[0]?.elements[0]).toMatchObject({ phases: 3 })
    expect(rejection(addElement(id(10), ats(20, 0, 4, { phases: 5 as never }))(c))).toBe('invalid')
  })
})

describe('feed default colours by role', () => {
  const c = content({
    inputCables: [inputCable(1, [2, 3, 4, 5], ['red', 'red', 'red', 'red'])],
    rails: [
      rail(
        10,
        40,
        150,
        [element(20, 0, 1, 2), element(21, 1, 1, 2)],
        [],
        [busbar(60, 'L3N', id(20), 2)],
      ),
    ],
  })

  it.each([
    [0, 'brown'],
    [1, 'blue'],
    [2, 'black'],
    [3, 'grey'],
  ] as const)(
    'a wire started on feed role %i is %s regardless of the toolbar colour',
    (role, colour) => {
      expect(FEED_COLOURS[role]).toBe(colour)
      expect(defaultWireColour(c, feed(id(60), role), 'red')).toBe(colour)
    },
  )

  it('error: an unknown role falls back to brown, not the toolbar colour', () => {
    expect(defaultWireColour(c, feed(id(60), 9), 'red')).toBe('brown')
  })

  it('the busbar colour does not change the feed colour (appearance only)', () => {
    const coloured = content({
      rails: [
        rail(
          10,
          40,
          150,
          [element(20, 0, 1, 2), element(21, 1, 1, 2)],
          [],
          [{ ...busbar(60, 'L3N', id(20), 2), colour: 'green-yellow' }],
        ),
      ],
    })
    expect(defaultWireColour(coloured, feed(id(60), 3), 'red')).toBe('grey')
  })
})

describe('names of the terminals', () => {
  const c = content({
    rails: [
      rail(
        10,
        40,
        150,
        [ats(20, 0, 4, { phases: 3, marking: 'ATS1' }), element(21, 4, 1, 2)],
        [],
        [busbar(60, 'L3N', id(21), 1)],
      ),
    ],
  })

  it.each([
    [0, 'вхід А L1'],
    [1, 'вхід А N'],
    [2, 'вхід Б L1'],
    [3, 'вхід Б N'],
    [4, 'вхід А L2'],
    [5, 'вхід А L3'],
    [6, 'вхід Б L2'],
    [7, 'вхід Б L3'],
  ] as const)('ATS input role %i is named by source and line (%s)', (role, text) => {
    expect(describeEndpoint(c, pole(id(20), role, 'input'), t)).toContain(text)
  })

  it.each([
    [0, 'L1'],
    [1, 'N'],
    [2, 'L2'],
    [3, 'L3'],
  ] as const)('ATS output role %i is %s', (role, line) => {
    expect(describeEndpoint(c, pole(id(20), role, 'output'), t)).toBe(`АВР ATS1, вихід ${line}`)
  })

  it('a 1-phase ATS names its first line L, not L1', () => {
    const one = content({ rails: [rail(10, 40, 150, [ats(20, 0, 2, { marking: 'ATS1' })])] })
    expect(describeEndpoint(one, pole(id(20), 0, 'output'), t)).toBe('АВР ATS1, вихід L')
  })

  it.each([
    [0, 'L1'],
    [2, 'L2'],
    [3, 'L3'],
    [1, 'N'],
  ] as const)('busbar feed role %i is %s on a three-phase busbar', (role, name) => {
    expect(describeEndpoint(c, feed(id(60), role), t)).toBe(`шина 3P+N №1, вивід ${name}`)
  })

  it('error: an unknown feed role is shown as ?', () => {
    expect(describeEndpoint(c, feed(id(60), 7), t)).toContain('вивід ?')
  })

  it('a 3-phase ATS says so in its description, a 1-phase one does not', () => {
    expect(describeElement(ats(20, 0, 4, { phases: 3 }), t)).toContain('фаз: 3')
    expect(describeElement(ats(20, 0, 2), t)).not.toContain('фаз')
  })
})
