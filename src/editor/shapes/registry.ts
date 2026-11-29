/** One component per device style and accessory type; add a style by adding a file here and an entry below. */
import type { Component } from 'vue'
import type { AccessoryType, DeviceStyle, PanelElement } from '@/domain/panelContent'
import AtsShape from './AtsShape.vue'
import BreakerShape from './BreakerShape.vue'
import ContactorShape from './ContactorShape.vue'
import ImpulseRelayShape from './ImpulseRelayShape.vue'
import LampShape from './LampShape.vue'
import RcboShape from './RcboShape.vue'
import RcdShape from './RcdShape.vue'
import SocketShape from './SocketShape.vue'
import SpdShape from './SpdShape.vue'
import SwitchShape from './SwitchShape.vue'
import VoltageRelayShape from './VoltageRelayShape.vue'

export const deviceShapes: Record<DeviceStyle, Component> = {
  breaker: BreakerShape,
  rcd: RcdShape,
  voltageRelay: VoltageRelayShape,
  rcbo: RcboShape,
  switch: SwitchShape,
  contactor: ContactorShape,
  impulseRelay: ImpulseRelayShape,
}

export const accessoryShapes: Record<AccessoryType, Component> = {
  spd: SpdShape,
  socket: SocketShape,
  lamp: LampShape,
}

/** The shape of a style (an unknown style is rejected when the payload is parsed). */
export function shapeFor(style: DeviceStyle): Component {
  return deviceShapes[style]
}

/** The shape of any element: ATS, accessory by type, device by style. */
export function elementShape(element: PanelElement): Component {
  switch (element.kind) {
    case 'ats':
      return AtsShape
    case 'accessory':
      return accessoryShapes[element.accessoryType]
    case 'device':
      return shapeFor(element.style)
    default: {
      const unreachable: never = element
      return unreachable
    }
  }
}
