<script setup lang="ts">
import { computed } from 'vue'
import { useDisplay } from 'vuetify'
import { mdiAlertCircleOutline, mdiDeleteOutline, mdiRedo, mdiUndo } from '@mdi/js'
import { WIRE_COLOURS, WIRE_CROSS_SECTIONS } from '@/domain/limits'
import { colourName } from '@/domain/panelContent'
import { t } from '@/i18n'
import { useEditorContext } from './useEditor'

const colourItems = computed(() => WIRE_COLOURS.map((c) => ({ title: colourName(c, t), value: c })))
const sectionItems = WIRE_CROSS_SECTIONS.map((s) => ({ title: s, value: s }))
const ctx = useEditorContext()
const store = ctx.store
const { lgAndUp } = useDisplay()

// From lg up the toolbar is teleported into the middle of the app bar (App.vue); below that, or
// without the slot (a view mounted on its own), it stays a row in the page.
const hasTarget = document.querySelector('#app-header-center') !== null
const inHeader = computed(() => lgAndUp.value && hasTarget)

// While a wire is drawn undo steps the drawing back instead of the history.
const undoTitle = computed(() => {
  const d = ctx.drawing.value
  if (d) {
    return d.bends.length > 0
      ? t('editor.toolbar.undoRemoveBend')
      : t('editor.toolbar.undoCancelWire')
  }
  return store.undoLabel
    ? t('editor.toolbar.undoWith', { label: t(store.undoLabel) })
    : t('editor.toolbar.nothingToUndo')
})
</script>

<template>
  <Teleport to="#app-header-center" :disabled="!inHeader">
    <div
      class="toolbar"
      :class="{ 'in-header': inHeader }"
      role="toolbar"
      :aria-label="t('editor.toolbar.ariaLabel')"
    >
      <v-btn
        type="button"
        size="small"
        density="compact"
        :icon="mdiUndo"
        :disabled="!ctx.drawing.value && !store.canUndo"
        :title="undoTitle"
        :aria-label="
          store.undoLabel
            ? t('editor.toolbar.undoWith', { label: t(store.undoLabel) })
            : t('editor.toolbar.undo')
        "
        @click="ctx.undo"
      >
      </v-btn>
      <v-btn
        type="button"
        size="small"
        density="compact"
        :icon="mdiRedo"
        :disabled="!!ctx.drawing.value || !store.canRedo"
        :title="
          store.redoLabel
            ? t('editor.toolbar.redoWith', { label: t(store.redoLabel) })
            : t('editor.toolbar.nothingToRedo')
        "
        :aria-label="
          store.redoLabel
            ? t('editor.toolbar.redoWith', { label: t(store.redoLabel) })
            : t('editor.toolbar.redo')
        "
        @click="ctx.redo"
      >
      </v-btn>
      <v-btn
        type="button"
        size="small"
        density="compact"
        :disabled="!store.selection || store.readOnly"
        :icon="inHeader ? mdiDeleteOutline : undefined"
        :title="t('editor.toolbar.deleteSelectedTitle')"
        :aria-label="t('editor.toolbar.deleteSelected')"
        :text="inHeader ? undefined : t('editor.toolbar.deleteSelected')"
        @click="ctx.deleteSelected"
      />
      <v-divider vertical class="mx-1" />
      <v-select
        v-model="ctx.wireColour.value"
        :label="t('editor.toolbar.wireColour')"
        :items="colourItems"
        :disabled="store.readOnly"
        class="toolbar-select"
        @update:model-value="ctx.recolourDrawing"
      />
      <v-select
        v-model="ctx.wireCrossSection.value"
        :label="t('editor.toolbar.wireCrossSection')"
        :items="sectionItems"
        :disabled="store.readOnly"
        class="toolbar-select"
      />
      <template v-if="ctx.disabledReason.value.wire">
        <v-icon
          v-if="inHeader"
          :icon="mdiAlertCircleOutline"
          color="error"
          class="limit"
          role="img"
          :title="ctx.disabledReason.value.wire"
          :aria-label="ctx.disabledReason.value.wire"
        />
        <span v-else class="limit text-error">{{ ctx.disabledReason.value.wire }}</span>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  align-items: center;
  margin: 0.4rem 0;
}
.toolbar.in-header {
  margin: 0;
  flex-wrap: nowrap;
}
.toolbar-select {
  flex: 0 0 auto;
  width: 10.5rem;
  --v-input-control-height: 30px;
  --v-field-padding-top: 4px;
  --v-field-padding-bottom: 4px;
}
</style>
