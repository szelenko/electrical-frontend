<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { DeviceElement } from '@/domain/panelContent'
import DeviceFrame from './DeviceFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/**
 * Contactor: a manual state window (green "I" on, grey "O" off) and a coil symbol. The coil terminals
 * A1 / A2 and their captions are drawn by the frame (the power contacts are switched by hand, like any device).
 */
const props = defineProps<{
  element: DeviceElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const cx = computed(() => props.box.x + props.box.w / 2)
const winW = computed(() => Math.min(props.box.w * 0.6, 110))
const winY = computed(() => props.box.y + 280)
const WIN_H = 90
const coilW = computed(() => Math.min(props.box.w * 0.5, 80))
const coilY = computed(() => props.box.y + 450)
const COIL_H = 100
</script>

<template>
  <DeviceFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <rect
      :x="cx - winW / 2"
      :y="winY"
      :width="winW"
      :height="WIN_H"
      rx="8"
      class="window"
      :class="{ on: element.on }"
      v-bind="print?.stateWindow(element.on)"
      pointer-events="none"
    />
    <text
      :x="cx"
      :y="winY + WIN_H / 2 + 14"
      class="glyph"
      v-bind="print?.glyph(40)"
      text-anchor="middle"
      pointer-events="none"
    >
      {{ element.on ? 'I' : 'O' }}
    </text>
    <rect
      :x="cx - coilW / 2"
      :y="coilY"
      :width="coilW"
      :height="COIL_H"
      class="coil"
      v-bind="print?.symbol"
      pointer-events="none"
    />
    <line
      :x1="cx - coilW / 2"
      :y1="coilY + COIL_H"
      :x2="cx + coilW / 2"
      :y2="coilY"
      class="coil"
      v-bind="print?.symbol"
      pointer-events="none"
    />
  </DeviceFrame>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.window {
  fill: var(--schematic-part-strong);
  stroke: var(--schematic-frame);
  stroke-width: 4;
}
.window.on {
  fill: #2e9d3a;
}
.glyph {
  font-size: 40px;
  font-weight: 700;
  fill: #fff;
  user-select: none;
}
.coil {
  fill: none;
  stroke: var(--schematic-caption);
  stroke-width: 8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
