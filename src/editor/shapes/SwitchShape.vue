<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { DeviceElement } from '@/domain/panelContent'
import DeviceFrame from './DeviceFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/** Switch-disconnector (рубильник): one wide lever (up = on), no test button and no trip mark. */
const props = defineProps<{
  element: DeviceElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const cx = computed(() => props.box.x + props.box.w / 2)
const slotW = computed(() => Math.min(props.box.w * 0.6, 220))
const slotY = computed(() => props.box.y + 300)
const SLOT_H = 300
const LEVER_H = 150
const leverY = computed(() => (props.element.on ? slotY.value : slotY.value + SLOT_H - LEVER_H))
</script>

<template>
  <DeviceFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <rect
      :x="cx - slotW / 2"
      :y="slotY"
      :width="slotW"
      :height="SLOT_H"
      rx="8"
      class="slot"
      v-bind="print?.slot"
      pointer-events="none"
    />
    <rect
      :x="cx - slotW / 2 + 6"
      :y="leverY + 4"
      :width="slotW - 12"
      :height="LEVER_H - 8"
      rx="8"
      class="lever"
      :class="{ on: element.on }"
      v-bind="print?.lever(element.on)"
      pointer-events="none"
    />
    <text
      :x="cx"
      :y="leverY + LEVER_H / 2 + 14"
      class="glyph"
      v-bind="print?.glyph(40)"
      text-anchor="middle"
      pointer-events="none"
    >
      {{ element.on ? 'I' : 'O' }}
    </text>
  </DeviceFrame>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.slot {
  fill: var(--schematic-part);
  stroke: var(--schematic-part-edge);
  stroke-width: 4;
}
.lever {
  fill: #2b2f36;
}
.lever.on {
  fill: #c62828;
}
.glyph {
  font-size: 40px;
  font-weight: 700;
  fill: #fff;
  user-select: none;
}
</style>
