<script setup lang="ts">
import { computed } from 'vue'
import {
  busbarCover,
  busbarTypeName,
  issuesOfBusbar,
  maxBusbarCount,
  unjoinedNeutralCount,
} from '@/domain/busbars'
import { updateBusbar } from '@/domain/commands'
import {
  BLOCK_COLOURS,
  BUSBAR_TYPES,
  isThreePhaseBusbar,
  MAX_BUSBAR_COUNT,
  MIN_BUSBAR_COUNT,
} from '@/domain/limits'
import { colourName, type BusbarType, type WireColour } from '@/domain/panelContent'
import { t } from '@/i18n'
import { busbarIssueText, removedWiresText } from '../messages'
import CommitField from './CommitField.vue'
import SelectField from './SelectField.vue'
import { useCommit } from './useCommit'

const props = defineProps<{ id: string }>()
const { ctx, store, num, commit } = useCommit()
const found = computed(() => store.index?.busbars.get(props.id))
const issues = computed(() => (found.value ? issuesOfBusbar(found.value.rail, props.id) : []))
const maxCount = computed(() =>
  found.value
    ? Math.max(
        found.value.busbar.count,
        maxBusbarCount(found.value.rail, found.value.busbar.firstElementId, props.id),
      )
    : MAX_BUSBAR_COUNT,
)
/** Devices whose N pole stays unjoined on an `L3` busbar (a non-blocking warning, not a violation). */
const unjoinedNeutrals = computed(() => {
  const f = found.value
  const cover = f ? busbarCover(f.rail, f.busbar) : null
  return f && cover ? unjoinedNeutralCount(cover, f.busbar.type) : 0
})

function setColour(value: string) {
  const colour = value === '' ? null : (value as WireColour)
  ctx.run(updateBusbar(props.id, { colour }), 'editor.history.changeBusbarColour')
}

// a rejected change leaves the model as it was, so the select keeps showing the stored type
function onTypeChange(type: BusbarType) {
  const before = found.value?.busbar.type
  const outcome = ctx.run(updateBusbar(props.id, { type }), 'editor.history.changeBusbarType')
  // to or from a three-phase type the covered poles may be re-phased: say so (with the removed wires)
  if (outcome.ok && before && (isThreePhaseBusbar(before) || isThreePhaseBusbar(type))) {
    const removed = outcome.removedWires > 0 ? `${removedWiresText(outcome.removedWires, t)} ` : ''
    ctx.say(`${removed}${t('editor.busbarRephased')}`)
  }
}
const typeItems = BUSBAR_TYPES.map((type) => ({ title: busbarTypeName(type), value: type }))
const colourItems = computed(() =>
  BLOCK_COLOURS.map((c) => ({
    title: c ? colourName(c, t) : t('domain.colour.default'),
    value: c ?? '',
  })),
)
</script>

<template>
  <section v-if="found" :aria-label="t('props.busbar.ariaLabel')">
    <h3 class="text-subtitle-1 mb-2">{{ t('props.busbar.title') }}</h3>
    <SelectField
      :label="t('props.busbar.type')"
      :model-value="found.busbar.type"
      :items="typeItems"
      :disabled="store.readOnly"
      @update:model-value="onTypeChange"
    />
    <SelectField
      :label="t('props.colour')"
      :model-value="found.busbar.colour ?? ''"
      :items="colourItems"
      :disabled="store.readOnly"
      @update:model-value="setColour"
    />
    <CommitField
      :label="t('props.busbar.count')"
      type="number"
      :min="MIN_BUSBAR_COUNT"
      :max="maxCount"
      :model-value="found.busbar.count"
      :disabled="store.readOnly"
      @commit="
        (v) =>
          commit(num(v), (n) => updateBusbar(id, { count: n }), 'editor.history.changeBusbarLength')
      "
    />
    <p class="hint text-caption text-medium-emphasis">
      {{ t('props.busbar.hint', { max: maxCount }) }}
    </p>
    <p v-if="found.busbar.type !== 'L'" class="hint text-caption text-medium-emphasis">
      {{ t('props.busbar.hintLN') }}
    </p>
    <p
      v-if="isThreePhaseBusbar(found.busbar.type)"
      class="hint text-caption text-medium-emphasis"
      data-testid="busbar-rephase-hint"
    >
      {{ t('props.busbar.hint3P') }}
    </p>
    <v-alert
      v-if="unjoinedNeutrals > 0"
      type="warning"
      variant="tonal"
      density="compact"
      class="mb-2 text-body-2"
      data-testid="busbar-neutral-warning"
    >
      {{ t('props.busbar.neutralUnjoined', { n: unjoinedNeutrals }) }}
    </v-alert>
    <v-alert
      v-if="issues.length > 0"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-2 text-body-2"
    >
      <ul class="ps-4">
        <li v-for="issue in issues" :key="issue.kind">{{ busbarIssueText(issue.kind, t) }}</li>
      </ul>
    </v-alert>
    <v-btn
      type="button"
      size="small"
      color="error"
      :disabled="store.readOnly"
      @click="ctx.deleteSelected"
    >
      {{ t('props.busbar.delete') }}
    </v-btn>
  </section>
</template>
