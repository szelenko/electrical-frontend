<script setup lang="ts">
import { computed } from 'vue'
import type { ElementBox } from '@/domain/geometry'
import { atsInputName, atsOutputName, atsRoles } from '@/domain/ats'
import { terminalX } from '@/domain/geometry'
import { describeElement, type AtsElement } from '@/domain/panelContent'
import { t } from '@/i18n'
import { fitText } from './fitText'
import ScrewHead from './ScrewHead.vue'
import { usePrint } from '../printStyles'

const print = usePrint()

/**
 * Automatic transfer switch: two terminal groups (source A and B), a red rotary handle pointing to
 * A / 0 / B (the toggle zone) and two indicator lights. No internal conductor lines.
 */
const props = defineProps<{
  element: AtsElement
  box: ElementBox
  selected: boolean
  violation: boolean
}>()

const cx = computed(() => props.box.x + props.box.w / 2)
const w = computed(() => props.element.widthModules)
const swapped = computed(() => props.element.sidesSwapped)
const phases = computed(() => props.element.phases)
const threePhase = computed(() => phases.value === 3)
const roles = computed(() => atsRoles(phases.value))
const groupLabelY = computed(() => {
  // a 3-phase ATS keeps the terminal captions between the strip and the group label
  const shift = threePhase.value ? 30 : 0
  return swapped.value ? props.box.y + props.box.h - 118 - shift : props.box.y + 142 + shift
})
const inXs = computed(() => {
  const n = roles.value.input.length
  return roles.value.input.map((_, slot) => terminalX(props.box.x, w.value, slot, n))
})
const outXs = computed(() => {
  const n = roles.value.output.length
  return roles.value.output.map((_, slot) => terminalX(props.box.x, w.value, slot, n))
})
const groups = computed(() => {
  const half = inXs.value.length / 2
  const centre = (xs: number[]) => xs.reduce((sum, x) => sum + x, 0) / xs.length
  return [
    { text: t('domain.ats.sourceA'), x: centre(inXs.value.slice(0, half)) },
    { text: t('domain.ats.sourceB'), x: centre(inXs.value.slice(half)) },
  ]
})
/** Line captions (L1 / L2 / L3 / N) next to the terminals, drawn for a 3-phase ATS only. */
const captions = computed(() => {
  if (!threePhase.value) return []
  const topY = props.box.y + 134
  const bottomY = props.box.y + props.box.h - 116
  const inputY = swapped.value ? bottomY : topY
  const outputY = swapped.value ? topY : bottomY
  return [
    ...roles.value.input.map((role, slot) => ({
      key: `i${slot}`,
      x: inXs.value[slot] as number,
      y: inputY,
      text: atsInputName(role, 3).line,
    })),
    ...roles.value.output.map((role, slot) => ({
      key: `o${slot}`,
      x: outXs.value[slot] as number,
      y: outputY,
      text: atsOutputName(role, 3),
    })),
  ]
})
const inY = computed(() => (swapped.value ? props.box.y + props.box.h - 58 : props.box.y + 58))
const outY = computed(() => (swapped.value ? props.box.y + 58 : props.box.y + props.box.h - 58))
const screwR = computed(() => Math.min(30, (props.box.w / roles.value.input.length) * 0.4))
const handleY = computed(() => props.box.y + props.box.h / 2)
const r = computed(() => Math.min(80, props.box.w / 5))
const ANGLE = { A: -50, off: 0, B: 50 } as const
const angle = computed(() => ANGLE[props.element.state])
const title = computed(() => describeElement(props.element, t))
const panelW = computed(() => props.box.w - 28)
const atsName = computed(() =>
  props.element.label ? `${t('domain.ats.name')} ${props.element.label}` : t('domain.ats.name'),
)
</script>

<template>
  <g>
    <rect
      :x="box.x"
      :y="box.y"
      :width="box.w"
      :height="box.h"
      rx="10"
      class="body"
      :class="{ selected, violation }"
      v-bind="print?.atsBody"
      data-kind="element"
      data-testid="element"
      data-element-kind="ats"
      :data-id="element.id"
    >
      <title>{{ title }}</title>
    </rect>
    <rect
      :x="box.x + 6"
      :y="box.y"
      :width="box.w - 12"
      :height="110"
      class="strip"
      v-bind="print?.strip"
      pointer-events="none"
    />
    <rect
      :x="box.x + 6"
      :y="box.y + box.h - 110"
      :width="box.w - 12"
      :height="110"
      class="strip"
      v-bind="print?.strip"
      pointer-events="none"
    />
    <ScrewHead v-for="x in inXs" :key="`i${x}`" :x="x" :y="inY" :r="screwR" />
    <ScrewHead v-for="x in outXs" :key="`o${x}`" :x="x" :y="outY" :r="screwR" />
    <rect
      :x="box.x + 14"
      :y="box.y + 150"
      :width="panelW"
      :height="box.h - 300"
      rx="8"
      class="front"
      v-bind="print?.front"
      pointer-events="none"
    />
    <rect
      :x="box.x + 14"
      :y="handleY - r - 55"
      :width="panelW"
      :height="2 * r + 175"
      class="cover"
      v-bind="print?.atsCover"
      pointer-events="none"
    />
    <text
      v-for="c in captions"
      :key="c.key"
      :x="c.x"
      :y="c.y"
      text-anchor="middle"
      class="line-caption"
      v-bind="print?.pinLabel"
      pointer-events="none"
    >
      {{ c.text }}
    </text>
    <text
      v-for="g in groups"
      :key="g.text"
      :x="g.x"
      :y="groupLabelY"
      text-anchor="middle"
      class="group"
      v-bind="print?.atsGroup"
      pointer-events="none"
    >
      {{ g.text }}
    </text>
    <text
      v-if="element.marking"
      :x="cx"
      :y="box.y + 205"
      text-anchor="middle"
      class="marking"
      v-bind="{ ...print?.marking, ...fitText(element.marking, 36, panelW - 8) }"
      pointer-events="none"
    >
      {{ element.marking }}
    </text>
    <g pointer-events="none" data-testid="ats-state" :data-state="element.state">
      <text
        :x="cx - r - 40"
        :y="handleY + 12"
        text-anchor="middle"
        class="pos"
        v-bind="print?.atsPos"
      >
        {{ t('domain.ats.sourceA') }}
      </text>
      <text :x="cx" :y="handleY - r - 18" text-anchor="middle" class="pos" v-bind="print?.atsPos"
        >0</text
      >
      <text
        :x="cx + r + 40"
        :y="handleY + 12"
        text-anchor="middle"
        class="pos"
        v-bind="print?.atsPos"
      >
        {{ t('domain.ats.sourceB') }}
      </text>
      <circle :cx="cx" :cy="handleY" :r="r" class="handle" v-bind="print?.atsHandle" />
      <line
        :x1="cx"
        :y1="handleY"
        :x2="cx"
        :y2="handleY - r * 0.85"
        class="pointer"
        v-bind="print?.atsPointer"
        :transform="`rotate(${angle} ${cx} ${handleY})`"
      />
      <circle
        :cx="cx - 60"
        :cy="handleY + r + 60"
        r="14"
        class="led"
        :class="{ a: element.state === 'A' }"
        v-bind="print?.atsLed(element.state === 'A')"
      />
      <circle
        :cx="cx + 60"
        :cy="handleY + r + 60"
        r="14"
        class="led"
        :class="{ b: element.state === 'B' }"
        v-bind="print?.atsLed(element.state === 'B')"
      />
    </g>
    <text
      :x="cx"
      :y="box.y + box.h - 190"
      text-anchor="middle"
      class="label"
      v-bind="{ ...print?.label, ...fitText(atsName, 28, panelW - 8) }"
      pointer-events="none"
    >
      {{ atsName }}
    </text>
  </g>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.body {
  fill: var(--schematic-device);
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
.strip {
  fill: var(--schematic-device-alt);
}
.cover {
  fill: var(--schematic-part-strong);
}
.front {
  fill: var(--schematic-sheet);
  stroke: var(--schematic-rail);
  stroke-width: 4;
}
.group,
.pos {
  font-size: 32px;
  font-weight: 700;
  fill: var(--schematic-caption);
  user-select: none;
}
.pos {
  font-size: 34px;
}
.line-caption {
  font-size: 24px;
  font-weight: 600;
  fill: var(--schematic-muted);
  user-select: none;
}
.handle {
  fill: #c62828;
  stroke: #7f1717;
  stroke-width: 5;
}
.pointer {
  stroke: #fff;
  stroke-width: 14;
  stroke-linecap: round;
}
.led {
  fill: var(--schematic-part-strong);
  stroke: var(--schematic-frame);
  stroke-width: 3;
}
.led.a {
  fill: #2e9d3a;
}
.led.b {
  fill: #2e9d3a;
}
.marking {
  font-size: 36px;
  font-weight: 600;
  fill: var(--schematic-caption);
  user-select: none;
}
.label {
  font-size: 28px;
  fill: var(--schematic-caption);
  user-select: none;
}
</style>
