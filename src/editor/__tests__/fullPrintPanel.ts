import {
  accessory,
  addAuto,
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
  outputCable,
  panelWire,
  pole,
  rail,
  rowBlock,
  run,
  term,
} from '@/domain/__tests__/helpers'
import type { Endpoint, PanelContent } from '@/domain/panelContent'

/**
 * A panel that uses every drawing style: all device styles, ATS in all three states, an LN busbar, an L3N busbar over mixed devices, a 3-phase ATS and voltage relay, a grey wire,
 * rail and row blocks, a green-yellow wire, input and output cables of both loads, accessories and coil devices on a second rail, a bend outside
 * the sheet and a short circuit (inputs 2 and 3 joined directly). Deterministic (fixed ids).
 */
export function fullPrintPanel(): PanelContent {
  let c = content({
    inputCables: [inputCable(1, [2, 3], ['brown', 'blue']), inputCable(4, [5], ['green-yellow'])],
    outputCables: [
      outputCable(6, [7]),
      { ...outputCable(8, [9]), load: 'lighting', label: 'Світло' },
    ],
    terminalRow: [rowBlock(50, 0, 4), { ...rowBlock(52, 4, 2), colour: 'green-yellow' }],
    bottomTerminalRow: [rowBlock(51, 2, 2)],
    rails: [
      rail(
        10,
        40,
        150,
        [
          element(20, 0, 1, 1, { style: 'breaker', label: 'QF', marking: 'Q1' }),
          element(21, 1, 2, 2, { style: 'rcd', on: false }),
          element(22, 3, 2, 2, {
            style: 'voltageRelay',
            poles: [{ transit: false }, { transit: true }],
          }),
          element(23, 5, 2, 2),
          ats(24, 8, 3, { state: 'A' }),
          ats(25, 11, 3, { state: 'B' }),
          ats(26, 14, 3, { state: 'off' }),
        ],
        [block(40, 18, 1, 4), { ...block(42, 20, 1, 3), colour: 'green-yellow' }],
        [busbar(60, 'LN', id(20), 2)],
      ),
      // the newer elements: every device style with a coil and every accessory type and phase variant
      rail(
        11,
        40,
        150,
        [
          element(70, 0, 2, 2, { style: 'rcbo', label: 'QFD', marking: 'D1' }),
          element(71, 2, 2, 2, { style: 'switch', on: false }),
          coilDevice(72, 4, 1, 2, { label: 'KM1' }),
          coilDevice(73, 5, 1, 1, { style: 'impulseRelay', on: false }),
          accessory(74, 6, 'spd', 1, 2, { label: 'FV1' }),
          accessory(75, 8, 'spd', 3),
          accessory(76, 12, 'socket', null, 3, { marking: 'XS1' }),
          accessory(77, 15, 'lamp', 1),
          accessory(78, 16, 'lamp', 3, 1, { sidesSwapped: true, label: 'HL' }),
        ],
        [],
        [{ ...busbar(62, 'L', id(70), 2), colour: 'green-yellow' }],
      ),
      // three-phase: an L3N busbar over 1-, 2-, 3- and 4-pole devices (phase labels on every pole input),
      // a 3-phase voltage relay (three indicators) and a 3-phase ATS (line captions, 8 inputs / 4 outputs)
      rail(
        12,
        40,
        150,
        [
          element(100, 0, 1, 1),
          element(101, 1, 1, 2),
          element(102, 2, 1, 3),
          element(103, 3, 1, 4),
          element(104, 5, 4, 4, {
            style: 'voltageRelay',
            poles: [{ transit: false }, { transit: false }, { transit: false }, { transit: true }],
          }),
          ats(105, 10, 4, { phases: 3, state: 'B' }),
        ],
        [],
        [busbar(61, 'L3N', id(100), 4)],
      ),
    ],
  })
  c = run(c, addAuto(30, cw(id(2)), pole(id(20), 0, 'input'))).content
  c = run(c, addAuto(31, cw(id(5)), term(id(40), 0))).content
  // a short circuit: two different input wires joined directly
  c = run(c, addAuto(32, cw(id(3)), cw(id(2)))).content
  // wires on the coil terminals A1/A2 and on accessory terminals
  const coil = (n: 0 | 1): Endpoint => ({
    kind: 'pole',
    elementId: id(72),
    poleIndex: n,
    side: 'coil',
  })
  c = run(c, addAuto(80, cw(id(2)), coil(0))).content
  c = run(c, addAuto(81, cw(id(3)), coil(1))).content
  c = run(c, addAuto(82, cw(id(3)), pole(id(77), 0, 'input'))).content
  c = run(c, addAuto(83, cw(id(5)), pole(id(78), 3, 'input'))).content
  // three-phase feeds (L2 black, L3 grey, N blue) and a wire on a 3-phase ATS input
  c = run(c, addAuto(90, cw(id(5)), feed(id(61), 2))).content
  c = run(c, addAuto(91, cw(id(7)), feed(id(61), 3))).content
  c = run(c, addAuto(92, cw(id(9)), feed(id(61), 1))).content
  c = run(c, addAuto(93, cw(id(2)), pole(id(105), 4, 'input'))).content
  // a grey (L3) wire
  c = { ...c, wires: c.wires.map((w) => (w.id === id(91) ? { ...w, colour: 'grey' as const } : w)) }
  // bends outside the sheet on every side, a green-yellow wire and a busbar feed
  c.wires.push(panelWire(33, feed(id(60), 0), term(id(40), 1), [{ x: -400, y: 300 }]))
  c.wires.push(panelWire(34, term(id(50), 0, 'top'), term(id(51), 0, 'bottom')))
  c.wires.push({
    ...panelWire(35, cw(id(7)), term(id(40), 2), [
      { x: 6000, y: -300 },
      { x: 6000, y: 4000 },
    ]),
    colour: 'green-yellow',
  })
  c.wires.push(
    panelWire(36, cw(id(9)), term(id(40), 3), [
      { x: 5000, y: 9000 },
      { x: 200, y: 9000 },
    ]),
  )
  return c
}
