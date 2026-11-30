<script setup lang="ts">
import { computed } from 'vue'
import {
  BLOCK_GREY_HEX,
  railContactY,
  VBLOCK_INSET,
  MODULE,
  WIRE_COLOUR_HEX,
  type BlockBox,
} from '@/domain/geometry'
import { colourName, type TerminalBlock } from '@/domain/panelContent'
import { t } from '@/i18n'
import { usePrint } from './printStyles'

const print = usePrint()
/** The PE stripes are a thin dashed frame inside the body (half the stripe plus half the body frame stroke). */
const STRIPE_INSET = 9

/** A rail terminal block: one module wide, contacts in a column, wired from the left or the right. */
const props = defineProps<{
  block: TerminalBlock
  box: BlockBox
  selected: boolean
  violation: boolean
}>()

const fill = computed(() =>
  props.block.colour ? WIRE_COLOUR_HEX[props.block.colour] : BLOCK_GREY_HEX,
)
const cx = computed(() => props.box.x + MODULE / 2)
const ys = computed(() =>
  Array.from({ length: props.block.terminalCount }, (_, k) => railContactY(props.box, k)),
)
const first = computed(() => ys.value[0] ?? props.box.y)
const last = computed(() => ys.value[ys.value.length - 1] ?? props.box.y)
const title = computed(() => {
  const params = {
    count: props.block.terminalCount,
    colour: props.block.colour ? colourName(props.block.colour, t) : t('domain.colour.default'),
  }
  return props.block.label
    ? t('editor.shape.railBlockLabelled', { ...params, label: props.block.label })
    : t('editor.shape.railBlock', params)
})
</script>

<template>
  <g>
    <rect
      :x="box.x"
      :y="box.y"
      :width="box.w"
      :height="box.h"
      rx="8"
      class="body"
      :class="{ selected, violation }"
      :style="print ? undefined : { fill }"
      v-bind="print?.blockBody(fill)"
      data-kind="block"
      data-testid="block"
      data-block-zone="rail"
      :data-id="block.id"
    >
      <title>{{ title }}</title>
    </rect>
    <rect
      v-if="block.colour === 'green-yellow'"
      :x="box.x + STRIPE_INSET"
      :y="box.y + STRIPE_INSET"
      :width="Math.max(0, box.w - 2 * STRIPE_INSET)"
      :height="Math.max(0, box.h - 2 * STRIPE_INSET)"
      rx="2"
      class="stripes"
      v-bind="print?.stripes"
      pointer-events="none"
    />
    <line
      :x1="cx"
      :x2="cx"
      :y1="first"
      :y2="last"
      class="bar"
      v-bind="print?.blockBar"
      pointer-events="none"
    />
    <g v-for="(y, i) in ys" :key="i" pointer-events="none">
      <line
        :x1="box.x + VBLOCK_INSET"
        :x2="box.x + MODULE - VBLOCK_INSET"
        :y1="y"
        :y2="y"
        class="bar"
        v-bind="print?.blockBar"
      />
    </g>
    <text
      v-if="block.label && print"
      :x="cx + 22"
      :y="box.y + box.h - 40"
      :transform="`rotate(-90 ${cx + 22} ${box.y + box.h - 40})`"
      v-bind="print.blockLabelHalo(36)"
    >
      {{ block.label }}
    </text>
    <text
      v-if="block.label"
      :x="cx + 22"
      :y="box.y + box.h - 40"
      class="label"
      v-bind="print?.blockLabel(36)"
      :transform="`rotate(-90 ${cx + 22} ${box.y + box.h - 40})`"
      pointer-events="none"
    >
      {{ block.label }}
    </text>
  </g>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.body {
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
.stripes {
  fill: none;
  stroke: #f2c200;
  stroke-width: 12;
  stroke-dasharray: 30 30;
}
.bar {
  stroke: var(--schematic-frame);
  stroke-width: 8;
}
.label {
  font-size: 36px;
  fill: var(--schematic-caption);
  stroke: var(--schematic-sheet);
  stroke-width: 6px;
  paint-order: stroke;
  user-select: none;
}
</style>
