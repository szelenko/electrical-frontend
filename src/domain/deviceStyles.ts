/** Creation defaults per device style (changing the style later keeps width and poles). */
import type {
  AccessoryElement,
  AccessoryPhases,
  AccessoryType,
  DeviceElement,
  DeviceStyle,
  Phases,
} from './panelContent'
import type { MessageKey } from './translate'

export interface StyleDefaults {
  widthModules: number
  /** Transit flag per pole. */
  poles: boolean[]
  /** Message key of the style's name. */
  titleKey: MessageKey
  /** Message key of the history label of the toolbar action. */
  addLabelKey: MessageKey
}

export const DEVICE_STYLE_DEFAULTS: Record<DeviceStyle, StyleDefaults> = {
  breaker: {
    widthModules: 1,
    poles: [false],
    titleKey: 'domain.deviceStyle.breaker',
    addLabelKey: 'editor.history.addBreaker',
  },
  rcd: {
    widthModules: 2,
    poles: [false, false],
    titleKey: 'domain.deviceStyle.rcd',
    addLabelKey: 'editor.history.addRcd',
  },
  // the second pole (neutral) passes through
  voltageRelay: {
    widthModules: 2,
    poles: [false, true],
    titleKey: 'domain.deviceStyle.voltageRelay',
    addLabelKey: 'editor.history.addVoltageRelay',
  },
  rcbo: {
    widthModules: 2,
    poles: [false, false],
    titleKey: 'domain.deviceStyle.rcbo',
    addLabelKey: 'editor.history.addRcbo',
  },
  switch: {
    widthModules: 2,
    poles: [false, false],
    titleKey: 'domain.deviceStyle.switch',
    addLabelKey: 'editor.history.addSwitch',
  },
  contactor: {
    widthModules: 1,
    poles: [false, false],
    titleKey: 'domain.deviceStyle.contactor',
    addLabelKey: 'editor.history.addContactor',
  },
  impulseRelay: {
    widthModules: 1,
    poles: [false],
    titleKey: 'domain.deviceStyle.impulseRelay',
    addLabelKey: 'editor.history.addImpulseRelay',
  },
}

/**
 * Creation defaults of the three-phase mode of the add-element dialog (width and transit flags);
 * a style that is absent keeps its 1-phase defaults (impulse relay). A contactor's 4 poles fit 2
 * modules with the coil (poles + 1 <= 4 x width).
 */
const THREE_PHASE_DEFAULTS: Partial<
  Record<DeviceStyle, { widthModules: number; poles: boolean[] }>
> = {
  breaker: { widthModules: 3, poles: [false, false, false] },
  rcd: { widthModules: 4, poles: [false, false, false, false] },
  rcbo: { widthModules: 4, poles: [false, false, false, false] },
  voltageRelay: { widthModules: 4, poles: [false, false, false, true] },
  switch: { widthModules: 4, poles: [false, false, false, false] },
  contactor: { widthModules: 2, poles: [false, false, false, false] },
}

/** Width and transit flags of a new device of `style` in the 1- or 3-phase mode. */
export function deviceDefaults(
  style: DeviceStyle,
  phases: Phases = 1,
): { widthModules: number; poles: boolean[] } {
  return (phases === 3 ? THREE_PHASE_DEFAULTS[style] : undefined) ?? DEVICE_STYLE_DEFAULTS[style]
}

/** Styles with a coil: two extra terminals A1 (input edge) and A2 (output edge) that conduct nothing. */
export function hasCoil(style: DeviceStyle): boolean {
  return style === 'contactor' || style === 'impulseRelay'
}

/** A new device of `style` with its creation defaults, switched on. */
export function newDevice(
  style: DeviceStyle,
  id: string,
  offsetModules: number,
  phases: Phases = 1,
): DeviceElement {
  const d = deviceDefaults(style, phases)
  return {
    kind: 'device',
    style,
    id,
    offsetModules,
    widthModules: d.widthModules,
    label: '',
    marking: '',
    sidesSwapped: false,
    on: true,
    poles: d.poles.map((transit) => ({ transit })),
    state: null,
  }
}

// ---- accessories ----

/** Terminals of an accessory per side as role indices: 0 = L / L1, 1 = L2, 2 = L3, 3 = N, 4 = PE. */
export interface AccessoryTerminals {
  input: readonly number[]
  output: readonly number[]
}

const ROLE_L = 0
const ROLE_N = 3
const ROLE_PE = 4

/** The role/terminal table of `panel-domain` ("Accessories"), identical to the backend's `AccessoryType::terminals()`. */
export function accessoryTerminals(
  type: AccessoryType,
  phases: AccessoryPhases | null,
): AccessoryTerminals {
  const lines: readonly number[] = phases === 3 ? [0, 1, 2, 3] : [0, 3]
  switch (type) {
    case 'spd':
      return { input: lines, output: [ROLE_PE] }
    case 'socket':
      return { input: [ROLE_L, ROLE_N, ROLE_PE], output: [] }
    case 'lamp':
      return { input: lines, output: [] }
  }
}

const ROLE_NAMES = ['L', 'L2', 'L3', 'N', 'PE'] as const

/** "L" / "L1" (role 0 of a 3-phase accessory) / "L2" / "L3" / "N" / "PE"; `?` for an unknown role. */
export function accessoryRoleName(role: number, phases: AccessoryPhases | null): string {
  if (role === 0) return phases === 3 ? 'L1' : 'L'
  return ROLE_NAMES[role] ?? '?'
}

/** Whether the accessory type has the `phases` setting (surge protector and lamp). */
export function accessoryHasPhases(type: AccessoryType): boolean {
  return type !== 'socket'
}

/** Default width in modules: surge protector 2 (1 phase) / 4 (3 phases), socket 3, lamp 1. */
export function accessoryDefaultWidth(type: AccessoryType, phases: AccessoryPhases | null): number {
  switch (type) {
    case 'spd':
      return phases === 3 ? 4 : 2
    case 'socket':
      return 3
    case 'lamp':
      return 1
  }
}

export const ACCESSORY_DEFAULTS: Record<
  AccessoryType,
  { phases: AccessoryPhases | null; titleKey: MessageKey; addLabelKey: MessageKey }
> = {
  spd: {
    phases: 1,
    titleKey: 'domain.accessory.type.spd',
    addLabelKey: 'editor.history.addSpd',
  },
  socket: {
    phases: null,
    titleKey: 'domain.accessory.type.socket',
    addLabelKey: 'editor.history.addSocket',
  },
  lamp: {
    phases: 1,
    titleKey: 'domain.accessory.type.lamp',
    addLabelKey: 'editor.history.addLamp',
  },
}

/** A new accessory of `type` with its creation defaults. */
export function newAccessory(
  type: AccessoryType,
  id: string,
  offsetModules: number,
  mode: Phases = 1,
): AccessoryElement {
  const phases = accessoryHasPhases(type) ? mode : null
  return {
    kind: 'accessory',
    accessoryType: type,
    phases,
    id,
    offsetModules,
    widthModules: accessoryDefaultWidth(type, phases),
    label: '',
    marking: '',
    sidesSwapped: false,
    style: null,
    state: null,
    on: null,
    poles: null,
  }
}
