<script setup lang="ts">
import { computed } from 'vue'
import { BLOCK_GREY_HEX, terminalX, WIRE_COLOUR_HEX, type BlockBox } from '@/domain/geometry'
import { colourName, type TerminalBlock } from '@/domain/panelContent'
import { t } from '@/i18n'
import { usePrint } from './printStyles'

const print = usePrint()
/** The PE stripes are a thin dashed frame inside the body (half the stripe plus half the body frame stroke). */
const STRIPE_INSET = 9

/** A terminal-row block: horizontal bar, contacts wired from the top or the bottom. */
const props = defineProps<{
  block: TerminalBlock
  box: BlockBox
  selected: boolean
  violation: boolean
}>()

const fill = computed(() =>
  props.block.colour ? WIRE_COLOUR_HEX[props.block.colour] : BLOCK_GREY_HEX,
)
const xs = computed(() =>
  Array.from({ length: props.block.terminalCount }, (_, i) =>
    terminalX(props.box.x, props.block.widthModules, i, props.block.terminalCount),
  ),
)
const midY = computed(() => props.box.y + props.box.h / 2)
const title = computed(() => {
  const params = {
    count: props.block.terminalCount,
    colour: props.block.colour ? colourName(props.block.colour, t) : t('domain.colour.default'),
  }
  return props.block.label
    ? t('editor.shape.rowBlockLabelled', { ...params, label: props.block.label })
    : t('editor.shape.rowBlock', params)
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
      data-block-zone="row"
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
      :x1="xs[0]"
      :x2="xs[xs.length - 1]"
      :y1="midY"
      :y2="midY"
      class="bar"
      v-bind="print?.blockBar"
      pointer-events="none"
    />
    <g v-for="(x, i) in xs" :key="i" pointer-events="none">
      <line :x1="x" :x2="x" :y1="box.y" :y2="box.y + box.h" class="bar" v-bind="print?.blockBar" />
    </g>
    <text
      v-if="block.label && print"
      :x="box.x + box.w / 2"
      :y="midY + 14"
      text-anchor="middle"
      v-bind="print.blockLabelHalo(40)"
    >
      {{ block.label }}
    </text>
    <text
      v-if="block.label"
      :x="box.x + box.w / 2"
      :y="midY + 14"
      text-anchor="middle"
      class="label"
      v-bind="print?.blockLabel(40)"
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
  font-size: 40px;
  fill: var(--schematic-caption);
  stroke: var(--schematic-sheet);
  stroke-width: 6px;
  paint-order: stroke;
  user-select: none;
}
</style>
