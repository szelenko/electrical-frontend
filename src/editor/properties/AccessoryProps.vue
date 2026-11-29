<script setup lang="ts">
import { computed } from 'vue'
import { updateElement } from '@/domain/commands'
import { accessoryHasPhases } from '@/domain/deviceStyles'
import { ACCESSORY_PHASES, MAX_LABEL_LENGTH, MAX_MARKING_LENGTH } from '@/domain/limits'
import type { AccessoryPhases } from '@/domain/panelContent'
import { t } from '@/i18n'
import CommitField from './CommitField.vue'
import SelectField from './SelectField.vue'
import { useCommit } from './useCommit'

const props = defineProps<{ id: string }>()
const { ctx, store, num, commit } = useCommit()
const found = computed(() => {
  const f = store.index?.elements.get(props.id)
  return f && f.element.kind === 'accessory' ? { ...f, element: f.element } : undefined
})
const phaseItems = computed(() =>
  ACCESSORY_PHASES.map((n) => ({
    title: t('props.accessory.phaseOption', { n: String(n) }),
    value: n,
  })),
)
</script>

<template>
  <section v-if="found" :aria-label="t('props.accessory.ariaLabel')">
    <h3 class="text-subtitle-1 mb-2">{{ t('props.accessory.title') }}</h3>
    <p class="text-body-2" data-testid="accessory-type">
      {{ t('props.accessory.type') }}:
      {{ t(`domain.accessory.type.${found.element.accessoryType}`) }}
    </p>
    <SelectField
      v-if="accessoryHasPhases(found.element.accessoryType)"
      :label="t('props.accessory.phases')"
      :model-value="found.element.phases ?? 1"
      :items="phaseItems"
      :disabled="store.readOnly"
      @update:model-value="
        (phases: AccessoryPhases) =>
          ctx.run(updateElement(id, { phases }), 'editor.history.changeAccessoryPhases')
      "
    />
    <CommitField
      :label="t('props.name')"
      :maxlength="MAX_LABEL_LENGTH"
      :model-value="found.element.label"
      :disabled="store.readOnly"
      @commit="
        (v) => ctx.run(updateElement(id, { label: v }), 'editor.history.changeAccessoryLabel')
      "
    />
    <CommitField
      :label="t('props.marking')"
      :maxlength="MAX_MARKING_LENGTH"
      :model-value="found.element.marking"
      :disabled="store.readOnly"
      @commit="(v) => ctx.run(updateElement(id, { marking: v }), 'editor.history.changeMarking')"
    />
    <CommitField
      :label="t('props.element.width')"
      type="number"
      :min="1"
      :model-value="found.element.widthModules"
      :disabled="store.readOnly"
      @commit="
        (v) =>
          commit(
            num(v),
            (n) => updateElement(id, { widthModules: n }),
            'editor.history.changeAccessoryWidth',
          )
      "
    />
    <v-checkbox
      :label="t('props.accessory.swapped')"
      :model-value="found.element.sidesSwapped"
      :disabled="store.readOnly"
      density="compact"
      hide-details
      @update:model-value="
        (v) =>
          ctx.run(updateElement(id, { sidesSwapped: !!v }), 'editor.history.swapAccessorySides')
      "
    />
    <p class="hint text-caption text-medium-emphasis">{{ t('props.accessory.hint') }}</p>
    <v-btn
      type="button"
      size="small"
      color="error"
      :disabled="store.readOnly"
      @click="ctx.deleteSelected"
    >
      {{ t('props.accessory.delete') }}
    </v-btn>
  </section>
</template>
