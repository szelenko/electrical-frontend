<script setup lang="ts">
import { computed } from 'vue'
import { atsInputName, atsOutputName } from '@/domain/ats'
import { accessoryRoleName } from '@/domain/deviceStyles'
import {
  elementTerminals,
  railContactY,
  terminalX,
  VBLOCK_INSET,
  MODULE,
  type BlockBox,
  type ElementBox,
} from '@/domain/geometry'
import type { PanelElement, Phases, PoleSide, TerminalBlock } from '@/domain/panelContent'
import { t } from '@/i18n'
import ToggleZone from './shapes/ToggleZone.vue'
import { toggleZone } from './shapes/toggleZones'
import { usePrint } from './printStyles'

const print = usePrint()

/**
 * Contact dots and their hit areas of one element, ATS or terminal block. Drawn in a layer above the
 * wires so the contacts stay clickable where a wire passes over them.
 */
const props = defineProps<{
  box: ElementBox | BlockBox
  element?: PanelElement
  block?: TerminalBlock
  readOnly?: boolean
}>()

const zone = computed(() =>
  props.element ? toggleZone(props.element, props.box as ElementBox, t) : null,
)

interface Spot {
  key: string
  x: number
  y: number
  r: number
  title: string
  attrs: Record<string, string | number>
}

/** "A L", "A N", "B L2" … (source letter in the current language). */
function atsInputTitle(i: number, phases: Phases): string {
  const { source, line } = atsInputName(i, phases)
  return `${t(source === 'A' ? 'domain.ats.sourceA' : 'domain.ats.sourceB')} ${line}`
}

function terminalTitle(element: PanelElement, side: PoleSide, index: number): string {
  if (side === 'coil') {
    return t('editor.contact.coil', { name: index === 0 ? 'A1' : 'A2' })
  }
  switch (element.kind) {
    case 'ats':
      return t(side === 'input' ? 'editor.contact.atsInput' : 'editor.contact.atsOutput', {
        name:
          side === 'input'
            ? atsInputTitle(index, element.phases)
            : atsOutputName(index, element.phases),
      })
    case 'accessory':
      return t('editor.contact.accessory', {
        role: accessoryRoleName(index, element.phases),
        side: t(`domain.side.${side}`),
      })
    case 'device':
      return t('editor.contact.pole', { n: index + 1, side: t(`domain.side.${side}`) })
    default: {
      const unreachable: never = element
      return unreachable
    }
  }
}

const spots = computed<Spot[]>(() => {
  const { box, element, block } = props
  const out: Spot[] = []
  if (element) {
    const b = box as ElementBox
    const isAts = element.kind === 'ats'
    for (const spot of elementTerminals(b)) {
      out.push({
        key: `${spot.side}${spot.index}`,
        x: spot.x,
        y: spot.y,
        // never wider than half the pitch, so neighbouring terminals stay pickable
        r: Math.min(isAts ? 34 : 38, Math.floor(b.w / spot.slots / 2)),
        title: terminalTitle(element, spot.side, spot.index),
        attrs: {
          'data-ep-kind': 'pole',
          'data-ep-a': element.id,
          'data-ep-b': spot.index,
          'data-ep-side': spot.side,
        },
      })
    }
  } else if (block) {
    const b = box as BlockBox
    const row = b.railId === null
    for (let i = 0; i < block.terminalCount; i++) {
      for (const side of row ? (['top', 'bottom'] as const) : (['left', 'right'] as const)) {
        out.push({
          key: `${side}${i}`,
          x: row
            ? terminalX(b.x, block.widthModules, i, block.terminalCount)
            : side === 'left'
              ? b.x + VBLOCK_INSET
              : b.x + MODULE - VBLOCK_INSET,
          y: row ? (side === 'top' ? b.y : b.y + b.h) : railContactY(b, i),
          r: row ? 38 : 30,
          title: t('editor.contact.terminal', { n: i + 1 }),
          attrs: {
            'data-ep-kind': 'terminal',
            'data-ep-a': block.id,
            'data-ep-b': i,
            'data-ep-cs': side,
          },
        })
      }
    }
  }
  return out
})
</script>

<template>
  <g>
    <ToggleZone
      v-if="zone && element && !print"
      :id="element.id"
      :x="zone.x"
      :y="zone.y"
      :width="zone.width"
      :height="zone.height"
      :label="zone.label"
      :read-only="readOnly ?? false"
    />
    <template v-for="spot in spots" :key="spot.key">
      <circle
        :cx="spot.x"
        :cy="spot.y"
        r="18"
        class="terminal"
        v-bind="print?.terminal"
        pointer-events="none"
      />
      <circle
        v-if="!print"
        :cx="spot.x"
        :cy="spot.y"
        :r="spot.r"
        class="terminal-hit"
        data-kind="terminal"
        data-testid="terminal"
        v-bind="spot.attrs"
      >
        <title>{{ spot.title }}</title>
      </circle>
    </template>
  </g>
</template>

<style scoped>
/* Print copy: keep in sync with the literal attributes in editor/printStyles.ts (PDF export, PrintSchematic.vue). */
.terminal {
  fill: var(--schematic-sheet);
  stroke: var(--schematic-frame);
  stroke-width: 6;
}
.terminal-hit {
  fill: transparent;
  cursor: crosshair;
}
.terminal-hit:hover {
  fill: color-mix(in srgb, var(--schematic-selection) 30%, transparent);
}
</style>
