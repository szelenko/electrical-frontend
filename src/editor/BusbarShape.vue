<script setup lang="ts">
import { computed } from 'vue'
import { busbarFeedName, busbarTypeName, feedLabel } from '@/domain/busbars'
import { BLOCK_GREY_HEX, WIRE_COLOUR_HEX, type BusbarBox } from '@/domain/geometry'
import { isThreePhaseBusbar } from '@/domain/limits'
import { FEED_COLOURS } from '@/domain/wireDefaults'
import { t } from '@/i18n'
import { usePrint } from './printStyles'

const print = usePrint()
/** The PE stripes are a thin dashed frame inside the body (half the stripe plus half the body frame stroke). */
const STRIPE_INSET = 8

/**
 * A busbar: a thin bar lying against the input edge of the covered devices. `body` is drawn with the
 * bodies (above the wires), `contacts` holds the feeds and the edge handle (above everything).
 */
const props = defineProps<{
  layer: 'body' | 'contacts'
  box: BusbarBox
  selected: boolean
  violation: boolean
  /** Show the drag handle at the right end (selected, editable, not translucent). */
  handle: boolean
}>()

const title = computed(() =>
  t('editor.shape.busbar', {
    type: busbarTypeName(props.box.type),
    count: props.box.coveredCount,
  }),
)
const feeds = computed(() => [...props.box.feeds].map(([role, pt]) => ({ role, pt })))
const threePhase = computed(() => isThreePhaseBusbar(props.box.type))
/** Phase text inside the body at each covered pole input (three-phase busbars). */
const poleTexts = computed(() =>
  props.box.poleLabels.map((l, i) => ({
    key: `p${i}`,
    x: l.x,
    y: props.box.y + props.box.h / 2,
    text: l.text,
  })),
)
/** Phase text next to each feed, on the outward side of the feed point. */
const feedTexts = computed(() =>
  feeds.value.map(({ role, pt }) => ({
    key: `f${role}`,
    x: pt.x + 22,
    y: pt.y + (props.box.dir === 'up' ? -34 : 34),
    text: feedLabel(role),
  })),
)
const fill = computed(() => (props.box.colour ? WIRE_COLOUR_HEX[props.box.colour] : BLOCK_GREY_HEX))
const handleX = computed(() => props.box.x + props.box.w)
const handleY = computed(() => props.box.y + props.box.h / 2)
</script>

<template>
  <g v-if="layer === 'body'">
    <rect
      :x="box.x"
      :y="box.y"
      :width="box.w"
      :height="box.h"
      rx="10"
      class="bar"
      :class="{ selected, violation }"
      :style="print ? undefined : { fill }"
      v-bind="print?.busbar(fill)"
      data-kind="busbar"
      data-testid="busbar"
      :data-id="box.id"
    >
      <title>{{ title }}</title>
    </rect>
    <rect
      v-if="box.colour === 'green-yellow'"
      :x="box.x + STRIPE_INSET"
      :y="box.y + STRIPE_INSET"
      :width="Math.max(0, box.w - 2 * STRIPE_INSET)"
      :height="Math.max(0, box.h - 2 * STRIPE_INSET)"
      rx="2"
      class="stripes"
      v-bind="print?.stripes"
      pointer-events="none"
    />
    <template v-for="l in poleTexts" :key="l.key">
      <text
        v-if="print"
        :x="l.x"
        :y="l.y"
        text-anchor="middle"
        dominant-baseline="central"
        v-bind="print.phaseLabelHalo"
        pointer-events="none"
      >
        {{ l.text }}
      </text>
      <text
        :x="l.x"
        :y="l.y"
        text-anchor="middle"
        dominant-baseline="central"
        class="phase"
        v-bind="print?.phaseLabel"
        pointer-events="none"
        data-testid="busbar-phase"
      >
        {{ l.text }}
      </text>
    </template>
  </g>
  <g v-else>
    <template v-for="{ role, pt } in feeds" :key="role">
      <circle
        :cx="pt.x"
        :cy="pt.y"
        r="18"
        :fill="WIRE_COLOUR_HEX[FEED_COLOURS[role] ?? 'brown']"
        :style="print ? undefined : 'stroke: var(--schematic-sheet)'"
        v-bind="print?.busbarFeed"
        stroke-width="6"
        pointer-events="none"
      />
      <circle
        v-if="!print"
        :cx="pt.x"
        :cy="pt.y"
        :r="threePhase ? 24 : 26"
        class="terminal-hit"
        data-kind="terminal"
        data-testid="terminal"
        data-ep-kind="busbar"
        :data-ep-a="box.id"
        :data-ep-b="role"
      >
        <title>{{ t('editor.shape.busbarFeed', { feed: busbarFeedName(box.type, role) }) }}</title>
      </circle>
    </template>
    <template v-if="threePhase">
      <template v-for="l in feedTexts" :key="l.key">
        <text
          v-if="print"
          :x="l.x"
          :y="l.y"
          text-anchor="start"
          dominant-baseline="central"
          v-bind="print.phaseLabelHalo"
          pointer-events="none"
        >
          {{ l.text }}
        </text>
        <text
          :x="l.x"
          :y="l.y"
          text-anchor="start"
          dominant-baseline="central"
          class="phase"
          v-bind="print?.phaseLabel"
          pointer-events="none"
        >
          {{ l.text }}
        </text>
      </template>
    </template>
    <rect
      v-if="handle"
      :x="handleX - 14"
      :y="handleY - 40"
      width="28"
      height="80"
      rx="8"
      class="handle"
      data-kind="busbar-edge"
      data-testid="busbar-edge"
      :data-id="box.id"
    >
      <title>{{ t('editor.shape.busbarHandle') }}</title>
    </rect>
  </g>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.bar {
  fill: var(--schematic-part);
  stroke: #5c4306;
  stroke-width: 4;
  cursor: pointer;
}
.phase {
  font-size: 22px;
  font-weight: 600;
  fill: var(--schematic-caption);
  stroke: var(--schematic-sheet);
  stroke-width: 5px;
  paint-order: stroke;
  user-select: none;
}
.stripes {
  fill: none;
  stroke: #f2c200;
  stroke-width: 12;
  stroke-dasharray: 30 30;
}
.bar.selected {
  stroke: var(--schematic-selection);
  stroke-width: 12;
}
.bar.violation {
  stroke: var(--schematic-error);
  stroke-dasharray: 20 10;
  stroke-width: 12;
}
.terminal-hit {
  fill: transparent;
  cursor: crosshair;
}
.terminal-hit:hover {
  fill: color-mix(in srgb, var(--schematic-selection) 30%, transparent);
}
.handle {
  fill: var(--schematic-sheet);
  stroke: var(--schematic-selection);
  stroke-width: 8;
  cursor: ew-resize;
}
</style>
