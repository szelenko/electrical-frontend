<script setup lang="ts">
import { computed, provide } from 'vue'
import { computeLayout, MODULE, ROW_BLOCK_H, roundedPath, wirePolyline } from '@/domain/geometry'
import { ROW_IDS, rowBlocks, type PanelContent, type RowId } from '@/domain/panelContent'
import { t } from '@/i18n'
import AtsShape from './shapes/AtsShape.vue'
import { shapeFor } from './shapes/registry'
import BusbarShape from './BusbarShape.vue'
import CableRow from './CableRow.vue'
import ItemContacts from './ItemContacts.vue'
import { PRINT_STYLES, printBounds, printKey } from './printStyles'
import RailShape from './RailShape.vue'
import RowBlockShape from './RowBlockShape.vue'
import TerminalBlockShape from './TerminalBlockShape.vue'
import WirePath from './WirePath.vue'

/**
 * The schematic for the PDF export: the editor's drawing components in print mode (no selection,
 * hover, handles, translucent mode or dark casing; every style is a literal attribute). Layer order
 * and geometry are those of `PanelCanvas`. Serialised by `printSvg.ts`.
 */
const props = defineProps<{
  content: PanelContent
  /** Ids of the wires to mark with the short-circuit halo. */
  shortCircuitWires: ReadonlySet<string>
}>()

provide(printKey, PRINT_STYLES)

const layout = computed(() => computeLayout(props.content))
/** In millimetres; includes bends outside the sheet. */
const viewBox = computed(() => {
  const b = printBounds(props.content)
  return [b.x, b.y, b.w, b.h].join(' ')
})
const wires = computed(() =>
  props.content.wires.flatMap((wire) => {
    const pts = wirePolyline(layout.value, wire)
    return pts ? [{ wire, d: roundedPath(pts) }] : []
  }),
)
const rowBlockList = computed(() => ROW_IDS.flatMap((row) => rowBlocks(props.content, row)))
const ROW_BANDS: readonly RowId[] = ['top', 'bottom']
const rowY = (row: RowId) => (row === 'top' ? layout.value.topRowY : layout.value.bottomRowY)
const busbars = computed(() => [...layout.value.busbars.values()])
const noViolations: ReadonlySet<string> = new Set()
const noTitles: Readonly<Record<string, string>> = {}
</script>

<template>
  <svg xmlns="http://www.w3.org/2000/svg" :viewBox="viewBox">
    <g transform="scale(0.1)">
      <rect :width="layout.width" :height="layout.height" v-bind="PRINT_STYLES.sheet" />
      <RailShape
        v-for="rail in layout.rails"
        :key="rail.id"
        :rail="rail"
        :selected="false"
        :violation="false"
      />
      <g v-for="row in ROW_BANDS" :key="row">
        <rect
          :x="layout.railsLeft"
          :y="rowY(row)"
          :width="layout.railWidthModules * MODULE"
          :height="ROW_BLOCK_H"
          v-bind="PRINT_STYLES.rowBand"
        />
        <text :x="layout.railsLeft + 20" :y="rowY(row) - 20" v-bind="PRINT_STYLES.rowBandLabel">
          {{ t(`domain.rowTitle.${row}`) }}
        </text>
      </g>
      <!-- wires lie under the device bodies; contacts and feeds come above them -->
      <WirePath
        v-for="{ wire, d } in wires"
        :key="wire.id"
        :wire="wire"
        :d="d"
        :selected="false"
        :short-circuit="shortCircuitWires.has(wire.id)"
        :focused="false"
        :violation="false"
        :hit="false"
      />
      <g>
        <CableRow
          layer="body"
          :boxes="layout.cableBoxes"
          :selected-id="null"
          :violation-ids="noViolations"
          :titles="noTitles"
        />
        <RowBlockShape
          v-for="block in rowBlockList"
          :key="block.id"
          :block="block"
          :box="layout.blocks.get(block.id)!"
          :selected="false"
          :violation="false"
        />
        <template v-for="rail in content.rails" :key="rail.id">
          <TerminalBlockShape
            v-for="block in rail.terminalBlocks"
            :key="block.id"
            :block="block"
            :box="layout.blocks.get(block.id)!"
            :selected="false"
            :violation="false"
          />
          <template v-for="element in rail.elements" :key="element.id">
            <AtsShape
              v-if="element.kind === 'ats'"
              :element="element"
              :box="layout.elements.get(element.id)!"
              :selected="false"
              :violation="false"
            />
            <component
              :is="shapeFor(element.style)"
              v-else
              :element="element"
              :box="layout.elements.get(element.id)!"
              :selected="false"
              :violation="false"
            />
          </template>
        </template>
        <BusbarShape
          v-for="box in busbars"
          :key="box.id"
          layer="body"
          :box="box"
          :selected="false"
          :violation="false"
          :handle="false"
        />
      </g>
      <CableRow
        layer="contacts"
        :boxes="layout.cableBoxes"
        :selected-id="null"
        :violation-ids="noViolations"
        :titles="noTitles"
      />
      <ItemContacts
        v-for="block in rowBlockList"
        :key="block.id"
        :box="layout.blocks.get(block.id)!"
        :block="block"
      />
      <template v-for="rail in content.rails" :key="rail.id">
        <ItemContacts
          v-for="block in rail.terminalBlocks"
          :key="block.id"
          :box="layout.blocks.get(block.id)!"
          :block="block"
        />
        <ItemContacts
          v-for="element in rail.elements"
          :key="element.id"
          :box="layout.elements.get(element.id)!"
          :element="element"
          read-only
        />
      </template>
      <BusbarShape
        v-for="box in busbars"
        :key="box.id"
        layer="contacts"
        :box="box"
        :selected="false"
        :violation="false"
        :handle="false"
      />
    </g>
  </svg>
</template>
