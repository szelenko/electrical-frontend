<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { AccessoryElement } from '@/domain/panelContent'
import AccessoryFrame from './AccessoryFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/** Modular socket: a round Schuko-like face with two pin holes and earthing clips at the top and bottom. */
const props = defineProps<{
  element: AccessoryElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const cx = computed(() => props.box.x + props.box.w / 2)
const cy = computed(() => props.box.y + 450)
const r = computed(() => Math.min(props.box.w * 0.32, 180))
const pinDx = computed(() => r.value * 0.52)
const pinR = computed(() => r.value * 0.13)
const clipW = computed(() => r.value * 0.3)
const clipH = computed(() => r.value * 0.16)
</script>

<template>
  <AccessoryFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <circle :cx="cx" :cy="cy" :r="r" class="face" v-bind="print?.slot" pointer-events="none" />
    <circle
      :cx="cx"
      :cy="cy"
      :r="r * 0.82"
      class="ring"
      v-bind="print?.button"
      pointer-events="none"
    />
    <circle
      v-for="dx in [-pinDx, pinDx]"
      :key="dx"
      :cx="cx + dx"
      :cy="cy"
      :r="pinR"
      class="hole"
      v-bind="print?.hole"
      pointer-events="none"
    />
    <rect
      v-for="dy in [-r * 0.82, r * 0.82 - clipH]"
      :key="dy"
      :x="cx - clipW / 2"
      :y="cy + dy"
      :width="clipW"
      :height="clipH"
      class="clip"
      v-bind="print?.symbolFill"
      pointer-events="none"
    />
  </AccessoryFrame>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.face {
  fill: var(--schematic-part);
  stroke: var(--schematic-part-edge);
  stroke-width: 4;
}
.ring {
  fill: var(--schematic-device-alt);
  stroke: var(--schematic-part-edge);
  stroke-width: 4;
}
.hole {
  fill: #1c1f24;
}
.clip {
  fill: var(--schematic-caption);
}
</style>
