/** `energizedWireIds`: a wire is energised when its node shares a conducting component with an input-cable wire. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeContent } from '@/api/panels'
import type { Endpoint, PanelContent, PanelElement, TerminalBlock } from '../panelContent'
import { checkShortCircuits, energizedWireIds } from '../shortCircuit'
import {
  accessory,
  ats,
  block,
  busbar,
  coilDevice,
  content,
  cw,
  element,
  feed,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
  term,
} from './helpers'

/** Input cable id1 with wires id2 (L), id3 (N), id4 (PE). One rail with `elements`/`blocks`. */
function panel(
  wires: [number, Endpoint, Endpoint][],
  elements: PanelElement[] = [],
  blocks: TerminalBlock[] = [],
  busbars: ReturnType<typeof busbar>[] = [],
): PanelContent {
  return content({
    inputCables: [inputCable(1, [2, 3, 4], ['brown', 'blue', 'green-yellow'])],
    rails: [rail(10, 24, 150, elements, blocks, busbars)],
    wires: wires.map(([n, s, e]) => panelWire(n, s, e)),
  })
}
const energised = (c: PanelContent) => [...energizedWireIds(c)].sort()
const ids = (...ns: number[]) => ns.map(id).sort()

const B1 = block(40, 12, 1, 2)
const B2 = block(41, 14, 1, 2)
const DEV = id(20)

describe('energizedWireIds: success', () => {
  it.each([
    ['an L input wire', cw(id(2))],
    ['an N input wire', cw(id(3))],
    ['a PE input wire', cw(id(4))],
  ])('%s energises the wire attached to it', (_n, start) => {
    expect(energised(panel([[30, start, term(id(40), 0)]], [], [B1]))).toEqual(ids(30))
  })

  it('a wire reaches a second wire through a terminal-block bar', () => {
    const c = panel(
      [
        [30, cw(id(2)), term(id(40), 0)],
        [31, term(id(40), 1), term(id(41), 0)],
      ],
      [],
      [B1, B2],
    )
    expect(energised(c)).toEqual(ids(30, 31))
  })

  it.each([
    ['on', true, true],
    ['off', false, false],
  ])('a wire behind a breaker that is %s: energised=%s', (_n, on, expected) => {
    const c = panel(
      [
        [30, cw(id(2)), pole(DEV, 0, 'input')],
        [31, pole(DEV, 0, 'output'), term(id(40), 0)],
      ],
      [element(20, 0, 2, 1, { on })],
      [B1],
    )
    expect(energised(c)).toEqual(expected ? ids(30, 31) : ids(30))
  })

  it('a transit pole conducts although the device is off', () => {
    const c = panel(
      [
        [30, cw(id(3)), pole(DEV, 1, 'input')],
        [31, pole(DEV, 1, 'output'), term(id(40), 0)],
        [32, pole(DEV, 0, 'output'), term(id(41), 0)],
      ],
      [element(20, 0, 2, 2, { on: false, poles: [{ transit: false }, { transit: true }] })],
      [B1, B2],
    )
    expect(energised(c)).toEqual(ids(30, 31))
  })

  describe('ATS', () => {
    const wires = (inputIndex: number): [number, Endpoint, Endpoint][] => [
      [30, cw(id(2)), pole(DEV, inputIndex, 'input')],
      [31, pole(DEV, 0, 'output'), term(id(40), 0)],
    ]
    it.each([
      ['A', 0, 'A', true],
      ['A', 0, 'B', false],
      ['A', 0, 'off', false],
      ['B', 2, 'B', true],
      ['B', 2, 'A', false],
      ['B', 2, 'off', false],
    ] as const)(
      'source %s (input %i) with state %s: output energised=%s',
      (_s, input, state, on) => {
        const c = panel(wires(input), [ats(20, 0, 2, { state })], [B1])
        expect(energised(c)).toEqual(on ? ids(30, 31) : ids(30))
      },
    )
  })

  it('a busbar energises the input of every covered device', () => {
    const c = panel(
      [
        [30, cw(id(2)), feed(id(60), 0)],
        [31, pole(id(21), 0, 'input'), term(id(40), 0)],
      ],
      [element(20, 0, 2, 2), element(21, 2, 2, 2)],
      [B1],
      [busbar(60, 'L', DEV, 2)],
    )
    expect(energised(c)).toEqual(ids(30, 31))
  })

  it('a short-circuited pair of wires is still energised', () => {
    const c = panel(
      [
        [30, cw(id(2)), term(id(40), 0)],
        [31, cw(id(3)), term(id(40), 1)],
      ],
      [],
      [B1],
    )
    expect(energised(c)).toEqual(ids(30, 31))
  })
})

describe('energizedWireIds: error and negative cases', () => {
  it('an unconnected wire is not energised', () => {
    const c = panel([[30, term(id(40), 0), term(id(41), 0)]], [], [B1, B2])
    expect(energised(c)).toEqual([])
  })

  it('the same wire is not energised without a source wired to its bar', () => {
    const c = panel(
      [
        [30, cw(id(2)), term(id(40), 0)],
        [31, term(id(41), 0), term(id(41), 1)],
      ],
      [],
      [B1, B2],
    )
    expect(energised(c)).toEqual(ids(30))
  })

  it('without the busbar the covered device input is not energised', () => {
    const c = panel(
      [
        [30, cw(id(2)), pole(DEV, 0, 'input')],
        [31, pole(id(21), 0, 'input'), term(id(40), 0)],
      ],
      [element(20, 0, 2, 2), element(21, 2, 2, 2)],
      [B1],
    )
    expect(energised(c)).toEqual(ids(30))
  })

  it('coil terminals join nothing: the A2 wire stays dead', () => {
    const coil =
      (side: 'coil') =>
      (poleIndex: number): Endpoint => ({
        kind: 'pole',
        elementId: DEV,
        poleIndex,
        side,
      })
    const c = panel(
      [
        [30, cw(id(2)), coil('coil')(0)],
        [31, coil('coil')(1), term(id(40), 0)],
      ],
      [coilDevice(20, 0, 2, 2)],
      [B1],
    )
    expect(energised(c)).toEqual(ids(30))
  })

  it('accessory terminals join nothing: a wire on the SPD PE side is not energised', () => {
    const c = panel(
      [
        [30, cw(id(2)), pole(DEV, 0, 'input')],
        [31, pole(DEV, 4, 'output'), term(id(40), 0)],
      ],
      [accessory(20, 0, 'spd', 1)],
      [B1],
    )
    expect(energised(c)).toEqual(ids(30))
  })

  it('an empty panel has no energised wires', () => {
    expect(energizedWireIds(content())).toEqual(new Set())
  })

  it('a panel with an input cable but no wires has no energised wires', () => {
    expect(energizedWireIds(panel([]))).toEqual(new Set())
  })
})

describe('energizedWireIds: three-phase busbars', () => {
  // two 1-pole devices (phases L1, L2) and two 2-pole devices (pole 1 is N)
  const one = [element(20, 0, 1, 1), element(21, 1, 1, 1)]
  const two = [element(20, 0, 2, 2), element(21, 2, 2, 2)]

  it('L3: a covered pole fed through phase k is energised when that feed is wired', () => {
    const c = panel(
      [
        [30, cw(id(2)), feed(id(60), 0)],
        [31, cw(id(3)), feed(id(60), 2)],
        [32, pole(id(21), 0, 'input'), term(id(40), 0)],
      ],
      one,
      [B1],
      [busbar(60, 'L3', DEV, 2)],
    )
    expect(energised(c)).toEqual(ids(30, 31, 32))
  })

  it('L3: the second device is dead while its phase feed (L2) is not wired', () => {
    const c = panel(
      [
        [30, cw(id(2)), feed(id(60), 0)],
        [31, pole(id(20), 0, 'input'), term(id(40), 0)],
        [32, pole(id(21), 0, 'input'), term(id(41), 0)],
      ],
      one,
      [B1, B2],
      [busbar(60, 'L3', DEV, 2)],
    )
    expect(energised(c)).toEqual(ids(30, 31))
  })

  it('L3: the N pole (last pole of a 2-pole device) is not joined, so its wire is not energised', () => {
    const c = panel(
      [
        [30, cw(id(2)), feed(id(60), 0)],
        [31, pole(id(20), 0, 'input'), term(id(40), 0)],
        [32, pole(id(20), 1, 'input'), term(id(41), 0)],
      ],
      two,
      [B1, B2],
      [busbar(60, 'L3', DEV, 2)],
    )
    expect(energised(c)).toEqual(ids(30, 31))
  })

  it('L3N: the N pole is energised once the N feed is wired', () => {
    const c = panel(
      [
        [30, cw(id(3)), feed(id(60), 1)],
        [32, pole(id(20), 1, 'input'), term(id(41), 0)],
      ],
      two,
      [B1, B2],
      [busbar(60, 'L3N', DEV, 2)],
    )
    expect(energised(c)).toEqual(ids(30, 32))
  })
})

describe('energizedWireIds: shared short-circuit cases', () => {
  interface FixtureCase {
    name: string
    panel: Parameters<typeof normalizeContent>[0]
    expected: { valid: boolean }
  }
  const file = resolve(process.cwd(), '../shared/fixtures/short-circuit-cases.json')
  const cases = (JSON.parse(readFileSync(file, 'utf8')) as { cases: FixtureCase[] }).cases.filter(
    (c) => c.expected.valid,
  )

  it('has cases to check', () => {
    expect(cases.length).toBeGreaterThan(0)
  })

  it.each(cases.map((c) => [c.name, c] as const))(
    '%s: every wire of a short circuit is energised',
    (_name, c) => {
      const content = normalizeContent(c.panel)
      const live = energizedWireIds(content)
      for (const group of checkShortCircuits(content)) {
        for (const wireId of group.wireIds) expect(live.has(wireId)).toBe(true)
      }
    },
  )
})
