/**
 * ATS terminal tables of `panel-domain` ("ATS"): stable role indexes, source A/B joins by state and
 * the drawing order. A 1-phase ATS is exactly the first 4 inputs / 2 outputs of a 3-phase one.
 */
import { atsInputCount, atsOutputCount } from './limits'
import type { AtsElement, AtsState, Phases } from './panelContent'

/** Input role indexes of source A and of source B, per output `i` (`A[i]` / `B[i]`; cut to the output count). */
export const ATS_SOURCE_A: readonly number[] = [0, 1, 4, 5]
export const ATS_SOURCE_B: readonly number[] = [2, 3, 6, 7]

/** Role indexes in drawing order (left to right): the slot of a role is its position in the list. */
export function atsRoles(phases: Phases): { input: number[]; output: number[] } {
  return phases === 3
    ? { input: [0, 4, 5, 1, 2, 6, 7, 3], output: [0, 2, 3, 1] }
    : { input: [0, 1, 2, 3], output: [0, 1] }
}

/** The `[input, output]` pairs the ATS joins in `state` (empty for `off`). */
export function atsJoins(phases: Phases, state: AtsState): [number, number][] {
  if (state === 'off') return []
  const source = state === 'A' ? ATS_SOURCE_A : ATS_SOURCE_B
  return source.slice(0, atsOutputCount(phases)).map((input, output) => [input, output])
}

/** Whether `index` is a terminal an ATS with `phases` has on the given side. */
export function atsHasTerminal(phases: Phases, side: 'input' | 'output', index: number): boolean {
  const count = side === 'input' ? atsInputCount(phases) : atsOutputCount(phases)
  return Number.isInteger(index) && index >= 0 && index < count
}

/** Default width in modules of a new ATS: 2 (1 phase) / 4 (3 phases). */
export function atsDefaultWidth(phases: Phases): number {
  return phases === 3 ? 4 : 2
}

const INPUT_LINES = ['L', 'N', 'L', 'N', 'L2', 'L3', 'L2', 'L3'] as const
const OUTPUT_LINES = ['L', 'N', 'L2', 'L3'] as const

/** Source (`A`/`B`) and line name of input role `index`; the first line is `L1` on a 3-phase ATS. */
export function atsInputName(index: number, phases: Phases): { source: 'A' | 'B'; line: string } {
  const line = INPUT_LINES[index] ?? '?'
  return {
    source: ATS_SOURCE_A.includes(index) ? 'A' : 'B',
    line: phases === 3 && line === 'L' ? 'L1' : line,
  }
}

/** Line name of output role `index`. */
export function atsOutputName(index: number, phases: Phases): string {
  const line = OUTPUT_LINES[index] ?? '?'
  return phases === 3 && line === 'L' ? 'L1' : line
}

/** A new ATS in state A with its creation defaults (width 2 / 4 by phases). */
export function newAts(id: string, offsetModules: number, phases: Phases = 1): AtsElement {
  return {
    kind: 'ats',
    id,
    offsetModules,
    widthModules: atsDefaultWidth(phases),
    label: '',
    marking: '',
    sidesSwapped: false,
    style: null,
    state: 'A',
    on: null,
    poles: null,
    phases,
  }
}
