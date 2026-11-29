<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { DeviceElement } from '@/domain/panelContent'
import DeviceFrame from './DeviceFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/** Voltage relay: a display ("220" on, "---" off), an indicator and four small buttons. */
const props = defineProps<{
  element: DeviceElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const cx = computed(() => props.box.x + props.box.w / 2)
const dispW = computed(() => props.box.w - 60)
const dispX = computed(() => props.box.x + 30)
const dispY = computed(() => props.box.y + 250)
const DISP_H = 140
const size = computed(() => Math.min(90, dispW.value / 2.1))
/** One indicator, or one per phase (three) on a relay with three or more poles. */
const leds = computed(() =>
  (props.element.poles.length >= 3 ? [-44, 0, 44] : [0]).map((dx) => cx.value + dx),
)
const btnW = computed(() => Math.min(64, (dispW.value - 12) / 2))
const btns = computed(() =>
  [0, 1].flatMap((row) =>
    [0, 1].map((col) => ({
      x: cx.value - btnW.value - 6 + col * (btnW.value + 12),
      y: props.box.y + 530 + row * 70,
    })),
  ),
)
</script>

<template>
  <DeviceFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <rect
      :x="dispX"
      :y="dispY"
      :width="dispW"
      :height="DISP_H"
      rx="8"
      class="display"
      v-bind="print?.display"
      pointer-events="none"
    />
    <text
      :x="cx"
      :y="dispY + DISP_H / 2 + size * 0.35"
      text-anchor="middle"
      class="digits"
      :class="{ on: element.on }"
      :style="print ? undefined : { fontSize: `${size}px` }"
      v-bind="print ? { ...print.digits(element.on), 'font-size': size } : undefined"
      pointer-events="none"
    >
      {{ element.on ? '220' : '---' }}
    </text>
    <circle
      v-for="x in leds"
      :key="x"
      :cx="x"
      :cy="dispY + DISP_H + 50"
      r="14"
      class="led"
      :class="{ on: element.on }"
      v-bind="print?.led(element.on)"
      pointer-events="none"
    />
    <rect
      v-for="(b, i) in btns"
      :key="i"
      :x="b.x"
      :y="b.y"
      :width="btnW"
      :height="46"
      rx="23"
      class="button"
      v-bind="print?.button"
      pointer-events="none"
    />
  </DeviceFrame>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.display {
  fill: #1c1f24;
}
.digits {
  font-family: monospace;
  font-weight: 700;
  fill: #6b2f2c;
  user-select: none;
}
.digits.on {
  fill: #ff5a4d;
}
.led {
  fill: var(--schematic-part-strong);
}
.led.on {
  fill: #2e9d3a;
}
.button {
  fill: var(--schematic-device-alt);
  stroke: var(--schematic-part-edge);
  stroke-width: 4;
}
</style>
