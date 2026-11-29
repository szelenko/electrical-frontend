/** Limits mirroring the backend PanelContentValidator and entity constants (the backend is the source of truth). */
import type {
  AccessoryPhases,
  AccessoryType,
  BusbarType,
  DeviceStyle,
  Phases,
  WireColour,
  WireCrossSection,
} from './panelContent'

export const MAX_INPUT_CABLES = 20
export const MAX_OUTPUT_CABLES = 100
export const MAX_RAILS = 8
export const MAX_WIRES = 5000
export const MAX_BENDS_PER_WIRE = 50
export const MAX_TOTAL_BENDS = 20000
export const MIN_CABLE_WIRES = 1
export const MAX_CABLE_WIRES = 4
/** Panel-wide rail width bounds (modules). */
export const MAX_RAIL_WIDTH = 60
export const MIN_RAIL_WIDTH = 1
export const DEFAULT_RAIL_WIDTH_MODULES = 60
export const MAX_POLES_PER_MODULE = 4
/** Row blocks: contacts per module of width (width = ceil(contacts / 2)). */
export const MAX_TERMINALS_PER_MODULE = 2
export const MAX_ROW_BLOCKS = 60
export const MAX_ROW_BLOCK_TERMINALS = 60
export const MAX_RAIL_BLOCK_TERMINALS = 12
export const ATS_MIN_WIDTH = 2
/** Inputs / outputs of a 1-phase ATS (the first ones of a 3-phase ATS); see `atsInputCount`. */
export const ATS_INPUTS = 4
export const ATS_OUTPUTS = 2
export const ATS_PHASES: readonly Phases[] = [1, 3]
/** Inputs of an ATS: 4 (1 phase) or 8 (3 phases). */
export function atsInputCount(phases: Phases): number {
  return phases === 3 ? 8 : ATS_INPUTS
}
/** Outputs of an ATS: 2 (1 phase) or 4 (3 phases). */
export function atsOutputCount(phases: Phases): number {
  return phases === 3 ? 4 : ATS_OUTPUTS
}
export const MAX_LABEL_LENGTH = 16
export const MAX_MARKING_LENGTH = 6
export const MAX_DESCRIPTION_LENGTH = 255
export const MAX_CABLE_LABEL_LENGTH = 16

/** Busbars: per rail, devices covered (anchor included). */
export const MAX_BUSBARS_PER_RAIL = 30
export const MIN_BUSBAR_COUNT = 2
export const MAX_BUSBAR_COUNT = 60
export const BUSBAR_TYPES: readonly BusbarType[] = ['L', 'LN', 'L3', 'L3N']
/** Feed roles (`feedIndex`: 0 = L/L1, 1 = N, 2 = L2, 3 = L3) of each busbar type, in drawing order (left to right). */
export const BUSBAR_FEEDS: Readonly<Record<BusbarType, readonly number[]>> = {
  L: [0],
  LN: [0, 1],
  L3: [0, 2, 3],
  L3N: [0, 2, 3, 1],
}
/** Whether the busbar type is one of the three-phase ones. */
export function isThreePhaseBusbar(type: BusbarType): boolean {
  return type === 'L3' || type === 'L3N'
}

export const MAX_VOLTAGE = 99999.9
export const MAX_FREQUENCY = 999.99
export const MAX_CABLE_CROSS_SECTION = 999.99
export const MAX_SPACING_MM = 99999.9
export const SCALE_VOLTAGE = 1
export const SCALE_FREQUENCY = 2
export const SCALE_CABLE_CROSS_SECTION = 2
export const SCALE_SPACING = 1
/** Bend coordinate limit in tenths of a millimetre (99999.9 mm). */
export const MAX_COORD_U = 999999

export const DEFAULT_VOLTAGE = 230
export const DEFAULT_FREQUENCY = 50
export const DEFAULT_CABLE_CROSS_SECTION = 4
export const DEFAULT_RAIL_SPACING_MM = 150

export const DEVICE_STYLES: readonly DeviceStyle[] = [
  'breaker',
  'rcd',
  'voltageRelay',
  'rcbo',
  'switch',
  'contactor',
  'impulseRelay',
]
export const ACCESSORY_TYPES: readonly AccessoryType[] = ['spd', 'socket', 'lamp']
export const ACCESSORY_PHASES: readonly AccessoryPhases[] = [1, 3]
export const WIRE_COLOURS: readonly WireColour[] = [
  'black',
  'brown',
  'red',
  'blue',
  'grey',
  'green-yellow',
]
/** Terminal-block colours: grey (`null`) or a wire colour. */
export const BLOCK_COLOURS: readonly (WireColour | null)[] = [null, ...WIRE_COLOURS]
export const WIRE_CROSS_SECTIONS: readonly WireCrossSection[] = ['1', '1.5', '2.5', '4', '6']

/** Lowercase RFC 4122 UUID, as the backend accepts it. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export function isValidId(id: string): boolean {
  return UUID_PATTERN.test(id)
}

/** Text limits count Unicode code points, not UTF-16 units. */
export function codePointLength(text: string): number {
  return [...text].length
}

export function maxPolesForWidth(widthModules: number): number {
  return Math.max(1, Math.min(widthModules, MAX_RAIL_WIDTH) * MAX_POLES_PER_MODULE)
}
/** Most poles of a coil device of `widthModules`: the coil takes one slot on each edge. */
export function maxCoilPolesForWidth(widthModules: number): number {
  return Math.max(1, maxPolesForWidth(widthModules) - 1)
}
/** Pole count of a coil device within `1..maxCoilPolesForWidth` (the one coil density rule). */
export function coilPolesFit(poleCount: number, widthModules: number): boolean {
  return poleCount >= 1 && poleCount <= maxCoilPolesForWidth(widthModules)
}
export function minWidthForPoles(poleCount: number): number {
  return Math.max(1, Math.ceil(poleCount / MAX_POLES_PER_MODULE))
}
/** Width of a terminal-row block: exactly `ceil(contacts / 2)` modules. */
export function rowBlockWidth(terminalCount: number): number {
  return Math.max(1, Math.ceil(terminalCount / MAX_TERMINALS_PER_MODULE))
}

/** Rounds to `scale` decimal places (the value the backend stores). */
export function roundTo(value: number, scale: number): number {
  const factor = 10 ** scale
  return Math.round(value * factor) / factor
}

/** True when `value` has at most `scale` decimal places (same tolerance as the backend Decimal::exact). */
export function hasAtMostDecimals(value: number, scale: number): boolean {
  return Math.abs(value - roundTo(value, scale)) <= 1e-9
}

export interface DecimalRule {
  min: number
  minExclusive: boolean
  max: number
  scale: number
}

export const VOLTAGE_RULE: DecimalRule = {
  min: 0,
  minExclusive: true,
  max: MAX_VOLTAGE,
  scale: SCALE_VOLTAGE,
}
export const FREQUENCY_RULE: DecimalRule = {
  min: 0,
  minExclusive: false,
  max: MAX_FREQUENCY,
  scale: SCALE_FREQUENCY,
}
export const CABLE_CROSS_SECTION_RULE: DecimalRule = {
  min: 0,
  minExclusive: true,
  max: MAX_CABLE_CROSS_SECTION,
  scale: SCALE_CABLE_CROSS_SECTION,
}
export const SPACING_RULE: DecimalRule = {
  min: 0,
  minExclusive: false,
  max: MAX_SPACING_MM,
  scale: SCALE_SPACING,
}

/** A broken decimal rule: the backend's violation code and parameters plus its English message. */
export interface DecimalViolation {
  code: 'value.too_many_decimals' | 'value.out_of_range' | 'value.out_of_range_above_min'
  parameters: Record<string, number>
  message: string
}

/** Returns the violation, or null when the number satisfies the rule. */
export function decimalViolation(value: number, rule: DecimalRule): DecimalViolation | null {
  if (!Number.isFinite(value) || !hasAtMostDecimals(value, rule.scale)) {
    return {
      code: 'value.too_many_decimals',
      parameters: { decimals: rule.scale },
      message: `Must have at most ${rule.scale} decimal places.`,
    }
  }
  const rounded = roundTo(value, rule.scale)
  if (rounded < rule.min || (rule.minExclusive && rounded <= rule.min) || rounded > rule.max) {
    return {
      code: rule.minExclusive ? 'value.out_of_range_above_min' : 'value.out_of_range',
      parameters: { min: rule.min, max: rule.max },
      message: `Must be ${rule.minExclusive ? 'greater than' : 'at least'} ${rule.min} and at most ${rule.max}.`,
    }
  }
  return null
}

/** Returns an error message, or null when the number satisfies the rule. */
export function checkDecimal(value: number, rule: DecimalRule): string | null {
  return decimalViolation(value, rule)?.message ?? null
}
