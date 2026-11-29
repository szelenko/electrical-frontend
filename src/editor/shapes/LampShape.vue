<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { AccessoryElement } from '@/domain/panelContent'
import AccessoryFrame from './AccessoryFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/** Indicator lamp: one round lens, or three (L1 yellow, L2 green, L3 red) for a 3-phase lamp. */
const props = defineProps<{
  element: AccessoryElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const SINGLE = ['#2e9d3a']
const THREE = ['#f2c200', '#2e9d3a', '#d32f2f']

const cx = computed(() => props.box.x + props.box.w / 2)
const lenses = computed(() => {
  const colours = props.element.phases === 3 ? THREE : SINGLE
  const r =
    colours.length === 1 ? Math.min(props.box.w * 0.3, 52) : Math.min(props.box.w * 0.22, 38)
  const gap = colours.length === 1 ? 0 : 120
  const middle = props.box.y + 450
  return colours.map((fill, i) => ({
    fill,
    r,
    y: middle + (i - (colours.length - 1) / 2) * gap,
  }))
})
</script>

<template>
  <AccessoryFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <template v-for="(lens, i) in lenses" :key="i">
      <circle
        :cx="cx"
        :cy="lens.y"
        :r="lens.r"
        :fill="lens.fill"
        class="lens"
        v-bind="print?.lens(lens.fill)"
        pointer-events="none"
      />
      <circle
        :cx="cx - lens.r * 0.3"
        :cy="lens.y - lens.r * 0.3"
        :r="lens.r * 0.22"
        class="shine"
        fill="#ffffff"
        fill-opacity="0.55"
        pointer-events="none"
      />
    </template>
  </AccessoryFrame>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.lens {
  stroke: var(--schematic-frame);
  stroke-width: 4;
}
</style>
