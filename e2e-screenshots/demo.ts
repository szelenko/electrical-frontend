/** The demo panel of the user guide screenshots: built with the domain builders, serialised like the API does. */
import { checkShortCircuits } from '../src/domain/shortCircuit'
import {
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
  pole,
  rail,
  rowBlock,
  run,
  addAuto,
  term,
} from '../src/domain/__tests__/helpers'
import type { PanelContent, WireColour } from '../src/domain/panelContent'

export type Lang = 'uk' | 'en'

const TEXT = {
  uk: {
    name: 'Квартирний щит',
    grid: 'Мережа',
    generator: 'Генератор',
    sockets: 'Розетки',
    lights: 'Освітлення',
    rcd: 'ПЗВ',
  },
  en: {
    name: 'Apartment panel',
    grid: 'Grid',
    generator: 'Generator',
    sockets: 'Sockets',
    lights: 'Lighting',
    rcd: 'RCD',
  },
} as const

export const panelName = (lang: Lang) => TEXT[lang].name

/** Ids of the items the scenes select. */
export const IDS = {
  rail: id(80),
  ats: id(20),
  rcd: id(21),
  breaker: id(31),
  railBlock: id(40),
  rowBlock: id(50),
  busbar: id(60),
  inputCable: id(1),
  bendWire: id(106),
  freeContact: id(40),
} as const

const NEUTRAL = new Set([101, 103, 105, 107, 110, 111, 114])
const EARTH = new Set([112, 115])

/**
 * Two input cables (grid + generator) into an ATS and an RCD, an L busbar over four breakers, an RCBO,
 * a neutral and an earth bar on the first rail, a terminal block in each terminal row and two output cables.
 * With `short`, the grid phase is also wired to the neutral bar (a short circuit).
 */
export function demoContent(lang: Lang, short = false): PanelContent {
  const t = TEXT[lang]
  const colour = (cs: WireColour[]) => (c: { id: string }, i: number) => ({
    ...c,
    colour: cs[i] as WireColour,
  })
  let c = content({
    railWidthModules: 24,
    inputCables: [
      { ...inputCable(1, [2, 3], ['brown', 'blue']), label: t.grid },
      { ...inputCable(4, [5, 6], ['brown', 'blue']), label: t.generator },
    ],
    outputCables: [
      {
        ...outputCable(7, [8, 9, 10]),
        label: t.sockets,
        wires: outputCable(7, [8, 9, 10]).wires.map(colour(['brown', 'blue', 'green-yellow'])),
      },
      {
        ...outputCable(11, [12, 13]),
        label: t.lights,
        load: 'lighting' as const,
        wires: outputCable(11, [12, 13]).wires.map(colour(['brown', 'blue'])),
      },
    ],
    terminalRow: [rowBlock(50, 10, 4)],
    bottomTerminalRow: [rowBlock(51, 20, 4)],
    rails: [
      rail(
        80,
        24,
        150,
        [ats(20, 0, 2), element(21, 3, 2, 2, { style: 'rcd', label: t.rcd, marking: 'Q1' })],
        [
          { ...block(40, 6, 1, 6), colour: 'blue', label: 'N' },
          { ...block(41, 7, 1, 6), colour: 'green-yellow', label: 'PE' },
        ],
      ),
      rail(
        81,
        24,
        150,
        [
          element(30, 0, 1, 1, { label: 'QF1', marking: 'Q2' }),
          element(31, 1, 1, 1, { label: 'QF2', marking: 'Q3' }),
          element(32, 2, 1, 1, { label: 'QF3', marking: 'Q4' }),
          element(33, 3, 1, 1, { label: 'QF4', marking: 'Q5' }),
          element(34, 5, 2, 2, { style: 'rcbo', label: 'QFD', marking: 'Q6' }),
        ],
        [],
        [busbar(60, 'L', id(30), 4)],
      ),
    ],
  })
  const wires: [number, Parameters<typeof addAuto>[1], Parameters<typeof addAuto>[2]][] = [
    [100, cw(id(2)), pole(id(20), 0, 'input')],
    [101, cw(id(3)), pole(id(20), 1, 'input')],
    [102, cw(id(5)), pole(id(20), 2, 'input')],
    [103, cw(id(6)), pole(id(20), 3, 'input')],
    [104, pole(id(20), 0, 'output'), pole(id(21), 0, 'input')],
    [105, pole(id(20), 1, 'output'), pole(id(21), 1, 'input')],
    [106, pole(id(21), 0, 'output'), feed(id(60), 0)],
    [107, pole(id(21), 1, 'output'), term(id(40), 0)],
    [108, pole(id(30), 0, 'output'), cw(id(8))],
    [109, pole(id(31), 0, 'output'), cw(id(12))],
    [110, term(id(40), 1), cw(id(9))],
    [111, term(id(40), 2), cw(id(13))],
    [112, term(id(41), 0), cw(id(10))],
    [113, feed(id(60), 0), pole(id(34), 0, 'input')],
    [114, term(id(40), 3), pole(id(34), 1, 'input')],
    [115, term(id(41), 1), term(id(50), 0, 'bottom')],
  ]
  if (short) wires.push([199, cw(id(2)), term(id(40), 5, 'right')])
  for (const [n, s, e] of wires) c = run(c, addAuto(n, s, e)).content
  return {
    ...c,
    wires: c.wires.map((w) => {
      const n = Number.parseInt(w.id.slice(-12), 16)
      if (NEUTRAL.has(n)) return { ...w, colour: 'blue' as const }
      if (EARTH.has(n)) return { ...w, colour: 'green-yellow' as const }
      return w
    }),
  }
}

type Json = Record<string, unknown>
const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Domain content (bends in tenths of a mm) to the API payload (mm, `contactSide` on endpoints). */
export function toServer(c: PanelContent): Json {
  const endpoint = (e: Json): Json => ({ contactSide: null, ...e })
  const element = (e: Json): Json => ({ accessoryType: null, phases: null, ...e })
  const json = JSON.parse(JSON.stringify(c)) as Json
  const rails = json.rails as Json[]
  for (const r of rails) r.elements = (r.elements as Json[]).map(element)
  json.wires = (json.wires as Json[]).map((w) => ({
    ...w,
    start: endpoint(w.start as Json),
    end: endpoint(w.end as Json),
    bends: (w.bends as { x: number; y: number }[]).map((b) => ({ x: b.x / 10, y: b.y / 10 })),
  }))
  return json
}

export function shortCircuitsOf(c: PanelContent): unknown[] {
  return checkShortCircuits(c).map((g) => (isRecord(g) ? g : {}))
}
