<script setup lang="ts">
import { computed } from 'vue'
import { newAts } from '@/domain/ats'
import { newAccessory, newDevice } from '@/domain/deviceStyles'
import { NEW_RAIL_BLOCK, NEW_ROW_BLOCK } from '@/domain/terminalDefaults'
import {
  BUSBAR_FEED_X,
  BUSBAR_H,
  ELEMENT_H,
  elementTerminalCounts,
  MODULE,
  ROW_BLOCK_H,
} from '@/domain/geometry'
import type { BlockBox, BusbarBox, ElementBox } from '@/domain/geometry'
import { BUSBAR_FEEDS } from '@/domain/limits'
import type {
  AccessoryType,
  BusbarType,
  DeviceStyle,
  PanelElement,
  Phases,
  TerminalBlock,
} from '@/domain/panelContent'
import BusbarShape from './BusbarShape.vue'
import RowBlockShape from './RowBlockShape.vue'
import TerminalBlockShape from './TerminalBlockShape.vue'
import { elementShape } from './shapes/registry'

/** A small static picture of what an add-element card creates, drawn with the editor's own shapes. */
export type ThumbKind =
  | { kind: 'device'; style: DeviceStyle; phases?: Phases }
  | { kind: 'accessory'; type: AccessoryType; phases?: Phases }
  | { kind: 'ats'; phases?: Phases }
  | { kind: 'block' }
  | { kind: 'busbar'; type: BusbarType }
  | { kind: 'rowBlock' }

const props = defineProps<{ thumb: ThumbKind }>()

function elementBox(element: PanelElement, y = 0): ElementBox {
  return {
    id: 'thumb',
    railId: 'thumb',
    railIndex: 0,
    x: 0,
    y,
    w: element.widthModules * MODULE,
    h: ELEMENT_H,
    kind: element.kind,
    ...elementTerminalCounts(element),
    sidesSwapped: false,
  }
}

// One frame for every card keeps the scale true: the widest picture is 3 modules (socket), the tallest
// a device with a busbar; smaller pictures are centred in it.
const GAP = 20
// (a three-phase RCD, ATS or SPD is 4 modules: the 3-phase mode widens the frame)
const FRAME_H = ELEMENT_H + BUSBAR_H
const frameW = computed(() => {
  const th = props.thumb
  return ('phases' in th && th.phases === 3 ? 4 : 3) * MODULE
})
const view = computed(() => {
  const th = props.thumb
  switch (th.kind) {
    case 'device': {
      const el = newDevice(th.style, 'thumb', 0, th.phases)
      return {
        type: 'element' as const,
        w: el.widthModules * MODULE,
        h: ELEMENT_H,
        el: el as PanelElement,
        box: elementBox(el),
      }
    }
    case 'accessory': {
      const el = newAccessory(th.type, 'thumb', 0, th.phases)
      return {
        type: 'element' as const,
        w: el.widthModules * MODULE,
        h: ELEMENT_H,
        el: el as PanelElement,
        box: elementBox(el),
      }
    }
    case 'ats': {
      const el = newAts('thumb', 0, th.phases)
      return {
        type: 'element' as const,
        w: el.widthModules * MODULE,
        h: ELEMENT_H,
        el: el as PanelElement,
        box: elementBox(el),
      }
    }
    case 'block': {
      const block: TerminalBlock = {
        id: 'thumb',
        offsetModules: 0,
        ...NEW_RAIL_BLOCK,
        colour: null,
        label: '',
      }
      const box: BlockBox = {
        id: 'thumb',
        railId: 'thumb',
        row: null,
        railIndex: 0,
        x: 0,
        y: 0,
        w: NEW_RAIL_BLOCK.widthModules * MODULE,
        h: ELEMENT_H,
        ...NEW_RAIL_BLOCK,
      }
      return { type: 'block' as const, w: box.w, h: ELEMENT_H, block, bbox: box }
    }
    case 'rowBlock': {
      const block: TerminalBlock = {
        id: 'thumb',
        offsetModules: 0,
        ...NEW_ROW_BLOCK,
        colour: null,
        label: '',
      }
      const box: BlockBox = {
        id: 'thumb',
        railId: null,
        row: 'top',
        railIndex: null,
        x: 0,
        y: 0,
        w: NEW_ROW_BLOCK.widthModules * MODULE,
        h: ROW_BLOCK_H,
        ...NEW_ROW_BLOCK,
      }
      return { type: 'rowBlock' as const, w: box.w, h: ROW_BLOCK_H, block, bbox: box }
    }
    case 'busbar': {
      // two breakers with the bar lying against their input edge
      const els = [0, 1].map((i) => {
        const el = newDevice('breaker', `thumb${i}`, i)
        return { el, box: { ...elementBox(el, BUSBAR_H), x: i * MODULE, id: el.id } }
      })
      const bar: BusbarBox = {
        id: 'thumb',
        railId: 'thumb',
        railIndex: 0,
        type: th.type,
        colour: null,
        x: 0,
        y: 0,
        w: 2 * MODULE,
        h: BUSBAR_H,
        swapped: false,
        poleLabels: [],
        feeds: new Map(
          BUSBAR_FEEDS[th.type].map((role) => [
            role,
            { x: BUSBAR_FEED_X[th.type][role] as number, y: 0 },
          ]),
        ),
        dir: 'up',
        coveredCount: 2,
      }
      return { type: 'busbar' as const, w: 2 * MODULE, h: ELEMENT_H + BUSBAR_H, els, bar }
    }
    default: {
      const unreachable: never = th
      return unreachable
    }
  }
})
// a busbar thumbnail leaves room above the feeds for their phase labels
const labelRoom = computed(() => (props.thumb.kind === 'busbar' ? 40 : 0))
const viewBox = computed(
  () =>
    `${-GAP} ${-GAP - labelRoom.value} ${frameW.value + 2 * GAP} ${FRAME_H + 2 * GAP + labelRoom.value}`,
)
const shift = computed(
  () => `translate(${(frameW.value - view.value.w) / 2} ${(FRAME_H - view.value.h) / 2})`,
)

// The shapes carry canvas test hooks (data-testid element/block/busbar, data-id); tests scope canvas
// queries to `[data-testid=panel-canvas]`.
</script>

<template>
  <svg
    class="thumb"
    data-testid="add-element-thumb"
    :viewBox="viewBox"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
    focusable="false"
  >
    <g :transform="shift">
      <component
        :is="elementShape(view.el)"
        v-if="view.type === 'element'"
        :element="view.el"
        :box="view.box"
        :selected="false"
        :violation="false"
      />
      <TerminalBlockShape
        v-else-if="view.type === 'block'"
        :block="view.block"
        :box="view.bbox"
        :selected="false"
        :violation="false"
      />
      <RowBlockShape
        v-else-if="view.type === 'rowBlock'"
        :block="view.block"
        :box="view.bbox"
        :selected="false"
        :violation="false"
      />
      <template v-else>
        <component
          :is="elementShape(e.el)"
          v-for="e in view.els"
          :key="e.el.id"
          :element="e.el"
          :box="e.box"
          :selected="false"
          :violation="false"
        />
        <BusbarShape
          layer="body"
          :box="view.bar"
          :selected="false"
          :violation="false"
          :handle="false"
        />
        <BusbarShape
          layer="contacts"
          :box="view.bar"
          :selected="false"
          :violation="false"
          :handle="false"
        />
      </template>
    </g>
  </svg>
</template>

<style scoped>
.thumb {
  pointer-events: none;
  display: block;
  width: 100%;
  height: 100%;
}
</style>
