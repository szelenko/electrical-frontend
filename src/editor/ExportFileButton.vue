<script setup lang="ts">
import { computed, ref } from 'vue'
import { mdiExport } from '@mdi/js'
import { ApiError } from '@/api/problem'
import { describeFileError, downloadPanelFile } from '@/composables/panelFile'
import { t } from '@/i18n'
import { usePanelEditorStore } from '@/stores/panelEditor'
import { useEditorContext } from './useEditor'

/**
 * Exports the SAVED panel to an exchange file. A clean panel is exported at once; with unsaved
 * changes the user chooses between «save and export» and «export the saved version» (a stored v1
 * panel can only be saved first), like the PDF export.
 */
const editor = usePanelEditorStore()
const ctx = useEditorContext()

const emit = defineEmits<{
  /** The saved version is stale (409): the editor shows its conflict flow. */
  conflict: [currentVersion: number | null]
}>()

const open = ref(false)
const working = ref(false)
const error = ref<string[]>([])

const unsaved = computed(() => editor.dirty && !editor.readOnly)
/** A stored v1 panel is refused by the server until it is saved from the editor. */
const outdated = computed(() => editor.savedLayoutVersion === 1 && !editor.readOnly)
/** A trashed panel with a stored v1 layout cannot be saved here: it must be restored first. */
const outdatedReadOnly = computed(() => editor.savedLayoutVersion === 1 && editor.readOnly)

function start() {
  error.value = []
  if (outdatedReadOnly.value) open.value = true
  else if (unsaved.value) open.value = true
  else void exportSaved()
}

async function exportSaved() {
  const panelId = editor.panelId
  if (panelId === null) return
  working.value = true
  error.value = []
  try {
    const filename = await downloadPanelFile(panelId, editor.name, editor.baseVersion)
    if (editor.panelId !== panelId) return
    ctx.say(t('panels.file.exported', { name: filename }))
    open.value = false
  } catch (e) {
    if (editor.panelId !== panelId) return
    if (e instanceof ApiError && (e.status === 409 || e.type === 'panel_version_conflict')) {
      emit('conflict', e.currentVersion)
      open.value = false
    } else {
      error.value = describeFileError(e, { trashed: editor.readOnly })
      open.value = true
    }
  } finally {
    working.value = false
  }
}

async function saveAndExport() {
  const panelId = editor.panelId
  working.value = true
  error.value = []
  const result = await editor.save()
  working.value = false
  if (editor.panelId !== panelId) return
  if (result === 'saved') {
    const n = editor.shortCircuits.length
    ctx.say(
      n > 0 ? t('panels.view.savedWithShortCircuits', { n }) : t('panels.view.saved'),
      n > 0 ? 'error' : 'info',
    )
    return exportSaved()
  }
  // the page shows why the save failed; a conflict opens its own dialog
  if (editor.conflict) open.value = false
  else error.value = [t('editor.exportFile.saveFailed')]
}
</script>

<template>
  <v-btn
    type="button"
    class="export-file"
    :prepend-icon="mdiExport"
    :loading="working"
    :disabled="working"
    @click="start"
  >
    {{ t('editor.exportFile.button') }}
  </v-btn>
  <v-dialog
    v-model="open"
    max-width="30rem"
    :persistent="working"
    aria-labelledby="export-file-title"
  >
    <v-card>
      <v-card-title id="export-file-title" class="text-wrap">
        {{ t('editor.exportFile.title') }}
      </v-card-title>
      <v-card-text>
        <v-alert
          v-if="unsaved"
          type="warning"
          variant="tonal"
          density="compact"
          data-testid="export-file-unsaved"
        >
          {{ t('editor.exportFile.unsaved') }}
        </v-alert>
        <v-alert v-if="outdated" type="info" variant="tonal" density="compact" class="mt-3">
          {{ t('editor.exportFile.outdated') }}
        </v-alert>
        <v-alert
          v-if="outdatedReadOnly"
          type="info"
          variant="tonal"
          density="compact"
          data-testid="export-file-outdated-readonly"
        >
          {{ t('editor.exportFile.outdatedReadOnly') }}
        </v-alert>
        <v-alert
          v-if="error.length > 0"
          type="error"
          variant="tonal"
          density="compact"
          class="mt-3"
        >
          <ul>
            <li v-for="(line, i) in error" :key="i">{{ line }}</li>
          </ul>
        </v-alert>
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <v-btn type="button" :disabled="working" @click="open = false">
          {{ t('common.cancel') }}
        </v-btn>
        <v-btn
          v-if="!outdated && !outdatedReadOnly"
          type="button"
          :disabled="working"
          :variant="unsaved ? 'tonal' : 'flat'"
          :color="unsaved ? undefined : 'primary'"
          @click="exportSaved"
        >
          {{ unsaved ? t('editor.exportFile.exportSaved') : t('editor.exportFile.export') }}
        </v-btn>
        <v-btn
          v-if="unsaved"
          type="button"
          color="primary"
          variant="flat"
          :disabled="working || !editor.canSave"
          @click="saveAndExport"
        >
          {{ t('editor.exportFile.saveAndExport') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
