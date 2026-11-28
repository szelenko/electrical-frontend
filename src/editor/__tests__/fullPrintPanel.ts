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
import type { PanelContent } from '@/domain/panelContent'

/**
 * A panel that uses every drawing style: all device styles, ATS in all three states, an LN busbar,
 * rail and row blocks, a green-yellow wire, input and output cables of both loads, a bend outside
 * the sheet and a short circuit (inputs 2 and 3 joined directly). Deterministic (fixed ids).
 */
export function fullPrintPanel(): PanelContent {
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
        [block(40, 18, 1, 4)],
        [busbar(60, 'LN', id(20), 2)],
      ),
    ],
  })
  c = run(c, addAuto(30, cw(id(2)), pole(id(20), 0, 'input'))).content
  c = run(c, addAuto(31, cw(id(5)), term(id(40), 0))).content
  // a short circuit: two different input wires joined directly
  c = run(c, addAuto(32, cw(id(3)), cw(id(2)))).content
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
