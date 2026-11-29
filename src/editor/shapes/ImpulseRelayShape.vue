<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { DeviceElement } from '@/domain/panelContent'
import DeviceFrame from './DeviceFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/** Impulse relay: a round push button and a state LED (green = on) with its I / O caption. */
const props = defineProps<{
  element: DeviceElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const cx = computed(() => props.box.x + props.box.w / 2)
const buttonR = computed(() => Math.min(props.box.w * 0.28, 44))
const buttonY = computed(() => props.box.y + 360)
const ledY = computed(() => props.box.y + 480)
</script>

<template>
  <DeviceFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <circle
      :cx="cx"
      :cy="buttonY"
      :r="buttonR"
      class="button"
      v-bind="print?.button"
      pointer-events="none"
    />
    <circle
      :cx="cx"
      :cy="buttonY"
      :r="buttonR * 0.6"
      class="button-face"
      v-bind="print?.slot"
      pointer-events="none"
    />
    <circle
      :cx="cx"
      :cy="ledY"
      r="16"
      class="led"
      :class="{ on: element.on }"
      v-bind="print?.stateWindow(element.on)"
      pointer-events="none"
    />
    <text
      :x="cx"
      :y="ledY + 62"
      class="io"
      :class="{ on: element.on }"
      v-bind="print?.io(element.on)"
      text-anchor="middle"
      pointer-events="none"
    >
      {{ element.on ? 'I' : 'O' }}
    </text>
  </DeviceFrame>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.button {
  fill: var(--schematic-device-alt);
  stroke: var(--schematic-part-edge);
  stroke-width: 4;
}
.button-face {
  fill: var(--schematic-part);
  stroke: var(--schematic-part-edge);
  stroke-width: 4;
}
.led {
  fill: var(--schematic-part-strong);
  stroke: var(--schematic-frame);
  stroke-width: 4;
}
.led.on {
  fill: #2e9d3a;
}
.io {
  font-size: 30px;
  font-weight: 700;
  fill: var(--schematic-part-strong);
  user-select: none;
}
.io.on {
  fill: var(--schematic-caption);
}
</style>
