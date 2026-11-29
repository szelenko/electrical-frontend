<script setup lang="ts">
import { computed } from 'vue'
import { accessoryRoleName } from '@/domain/deviceStyles'
import { elementTerminals, type ElementBox } from '@/domain/geometry'
import { describeElement, type AccessoryElement } from '@/domain/panelContent'
import { t } from '@/i18n'
import { fitText } from './fitText'
import ScrewHead from './ScrewHead.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/**
 * Common look of an accessory (surge protector, socket, lamp): body, terminal strips with a screw and a
 * role caption (L, L1, N, PE …) per terminal, a front panel with the marking and the label. The type
 * components put their symbol into the default slot. Accessories have no on/off state.
 */
const props = defineProps<{
  element: AccessoryElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const STRIP = 110
const PANEL_TOP = 150
const cx = computed(() => props.box.x + props.box.w / 2)
const panel = computed(() => ({
  x: props.box.x + 14,
  y: props.box.y + PANEL_TOP,
  w: props.box.w - 28,
  h: props.box.h - 2 * PANEL_TOP,
}))
const title = computed(() => describeElement(props.element, t))
const pins = computed(() => {
  const list = elementTerminals(props.box)
  return list.map((p) => {
    const top = p.y === props.box.y
    const pitch = props.box.w / p.slots
    return {
      key: `${p.side}${p.index}`,
      x: p.x,
      screwY: top ? props.box.y + 58 : props.box.y + props.box.h - 58,
      labelY: top ? props.box.y + STRIP + 30 : props.box.y + props.box.h - STRIP - 10,
      r: Math.min(30, pitch * 0.4),
      size: Math.min(24, Math.floor(pitch * 0.55)),
      name: accessoryRoleName(p.index, props.element.phases),
    }
  })
})
</script>

<template>
  <g>
    <rect
      :x="box.x"
      :y="box.y"
      :width="box.w"
      :height="box.h"
      rx="10"
      class="body"
      :class="{ selected, violation }"
      v-bind="print?.deviceBody(true)"
      data-kind="element"
      data-testid="element"
      :data-accessory-type="element.accessoryType"
      :data-id="element.id"
    >
      <title>{{ title }}</title>
    </rect>
    <rect
      :x="box.x + 6"
      :y="box.y"
      :width="box.w - 12"
      :height="STRIP"
      class="strip"
      v-bind="print?.strip"
      pointer-events="none"
    />
    <rect
      :x="box.x + 6"
      :y="box.y + box.h - STRIP"
      :width="box.w - 12"
      :height="STRIP"
      class="strip"
      v-bind="print?.strip"
      pointer-events="none"
    />
    <template v-for="pin in pins" :key="pin.key">
      <ScrewHead :x="pin.x" :y="pin.screwY" :r="pin.r" />
      <text
        :x="pin.x"
        :y="pin.labelY"
        class="pin-label"
        text-anchor="middle"
        v-bind="{ ...print?.pinLabel, 'font-size': pin.size }"
        pointer-events="none"
      >
        {{ pin.name }}
      </text>
    </template>
    <rect
      :x="panel.x"
      :y="panel.y"
      :width="panel.w"
      :height="panel.h"
      rx="8"
      class="front"
      v-bind="print?.front"
      pointer-events="none"
    />
    <text
      v-if="element.marking"
      :x="cx"
      :y="panel.y + 48"
      class="marking"
      text-anchor="middle"
      v-bind="{ ...print?.marking, ...fitText(element.marking, 36, panel.w - 8) }"
      pointer-events="none"
    >
      {{ element.marking }}
    </text>
    <slot />
    <text
      v-if="element.label"
      :x="cx"
      :y="panel.y + panel.h - 24"
      class="label"
      text-anchor="middle"
      v-bind="{ ...print?.label, ...fitText(element.label, 28, panel.w - 8) }"
      pointer-events="none"
    >
      {{ element.label }}
    </text>
  </g>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.body {
  fill: var(--schematic-device);
  stroke: var(--schematic-frame);
  stroke-width: 6;
  cursor: grab;
}
.body.selected {
  stroke: var(--schematic-selection);
  stroke-width: 14;
}
.body.violation {
  stroke: var(--schematic-error);
  stroke-dasharray: 20 10;
  stroke-width: 14;
}
.strip {
  fill: var(--schematic-device-alt);
}
.front {
  fill: var(--schematic-sheet);
  stroke: var(--schematic-rail);
  stroke-width: 4;
}
.pin-label {
  font-weight: 600;
  fill: var(--schematic-muted);
  user-select: none;
}
.marking {
  font-size: 36px;
  font-weight: 600;
  fill: var(--schematic-caption);
  user-select: none;
}
.label {
  font-size: 28px;
  fill: var(--schematic-caption);
  user-select: none;
}
</style>
