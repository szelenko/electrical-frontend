<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import type { AccessoryElement } from '@/domain/panelContent'
import AccessoryFrame from './AccessoryFrame.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/** Surge protector (ПЗІП): a zigzag with an arrow across it between the lines and the PE terminal. */
const props = defineProps<{
  element: AccessoryElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const cx = computed(() => props.box.x + props.box.w / 2)
const top = computed(() => props.box.y + 280)
const amp = computed(() => Math.min(34, props.box.w * 0.14))
/** Straight lead, zigzag, straight lead; the swapped variant is the same symbol (it is symmetric). */
const zigzag = computed(() => {
  const x = cx.value
  const y = top.value
  const a = amp.value
  const steps = [0, 1, 2, 3, 4, 5].map((i) => `L${x + (i % 2 === 0 ? -a : a)} ${y + 50 + i * 35}`)
  return `M${x} ${y} L${x} ${y + 30} ${steps.join(' ')} L${x} ${y + 285} L${x} ${y + 340}`
})
const arrow = computed(() => {
  const x = cx.value
  const y = top.value
  const a = amp.value
  return `M${x - a * 2} ${y + 250} L${x + a * 2} ${y + 90}`
})
const head = computed(() => {
  const x = cx.value + amp.value * 2
  const y = top.value + 90
  return `${x},${y} ${x - 26},${y + 8} ${x - 8},${y + 30}`
})
</script>

<template>
  <AccessoryFrame :element="element" :box="box" :selected="selected" :violation="violation">
    <path :d="zigzag" class="symbol" v-bind="print?.symbol" pointer-events="none" />
    <path :d="arrow" class="symbol" v-bind="print?.symbol" pointer-events="none" />
    <polygon :points="head" class="fill" v-bind="print?.symbolFill" pointer-events="none" />
  </AccessoryFrame>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.symbol {
  fill: none;
  stroke: var(--schematic-caption);
  stroke-width: 8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.fill {
  fill: var(--schematic-caption);
}
</style>
