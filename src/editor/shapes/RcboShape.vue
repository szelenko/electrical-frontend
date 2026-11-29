<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { DeviceElement } from '@/domain/panelContent'
import DeviceFrame from './DeviceFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/** RCBO (АВДТ): a lever (up = on) on the left; a test button "T" and a Δ mark area on the right. */
const props = defineProps<{
  element: DeviceElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const leverX = computed(() => props.box.x + props.box.w * 0.3)
const rightX = computed(() => props.box.x + props.box.w * 0.7)
const slotW = computed(() => Math.min(props.box.w * 0.28, 70))
const slotY = computed(() => props.box.y + 270)
const SLOT_H = 240
const LEVER_H = 120
const leverY = computed(() => (props.element.on ? slotY.value : slotY.value + SLOT_H - LEVER_H))
const buttonR = computed(() => Math.min(34, props.box.w * 0.12))
const buttonY = computed(() => props.box.y + 340)
</script>

<template>
  <DeviceFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <rect
      :x="leverX - slotW / 2"
      :y="slotY"
      :width="slotW"
      :height="SLOT_H"
      rx="8"
      class="slot"
      v-bind="print?.slot"
      pointer-events="none"
    />
    <rect
      :x="leverX - slotW / 2 + 6"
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
      :x="leverX"
      :y="leverY + LEVER_H / 2 + 13"
      class="glyph"
      v-bind="print?.glyph(36)"
      text-anchor="middle"
      pointer-events="none"
    >
      {{ element.on ? 'I' : 'O' }}
    </text>
    <circle
      :cx="rightX"
      :cy="buttonY"
      :r="buttonR"
      class="test-button"
      v-bind="print?.testButton"
      pointer-events="none"
    />
    <text
      :x="rightX"
      :y="buttonY + 13"
      class="glyph t"
      v-bind="print?.glyphDark(36)"
      text-anchor="middle"
      pointer-events="none"
      >T</text
    >
    <text
      :x="rightX"
      :y="box.y + 520"
      class="delta"
      v-bind="print?.deltaMark"
      text-anchor="middle"
      pointer-events="none"
      >Δ</text
    >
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
.test-button {
  fill: #f2c200;
  stroke: #8a6d00;
  stroke-width: 4;
}
.glyph {
  font-size: 36px;
  font-weight: 700;
  fill: #fff;
  user-select: none;
}
.glyph.t {
  fill: #1f2733;
}
.delta {
  font-size: 44px;
  font-weight: 700;
  fill: var(--schematic-part-strong);
  user-select: none;
}
</style>
