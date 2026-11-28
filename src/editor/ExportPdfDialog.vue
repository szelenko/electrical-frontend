<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ApiError } from '@/api/problem'
import {
  PDF_ORIENTATIONS,
  PDF_PAPERS,
  formatScale,
  printScale,
  suggestPaper,
  type PdfOrientation,
  type PdfPaper,
} from '@/domain/pdfExport'
import { t } from '@/i18n'
import { usePanelEditorStore } from '@/stores/panelEditor'
import { describeExportError, downloadPdf, drawingSizeMm, exportPanelPdf } from './pdfExport'
import { useEditorContext } from './useEditor'

/**
 * PDF export of the SAVED panel: paper and orientation (A3 pre-selected for a large drawing); with
 * unsaved changes the user chooses between «save and export» and «export the saved version».
 */
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{
  /** The saved version is stale (409): the editor shows its conflict flow. */
  conflict: [currentVersion: number | null]
}>()

const editor = usePanelEditorStore()
const ctx = useEditorContext()

const paper = ref<PdfPaper>('A4')
const orientation = ref<PdfOrientation>('landscape')
const working = ref(false)
const error = ref<string | null>(null)

/** A panel still stored with the old layout cannot be exported until it has been saved from the editor. */
const outdated = computed(() => editor.savedLayoutVersion === 1)
/** What the PDF will show: the saved content, or for a stored v1 panel the converted one it is saved as. */
const shown = computed(() => (outdated.value ? editor.content : editor.savedContent))
const drawing = computed(() => (shown.value ? drawingSizeMm(shown.value) : null))
const suggestion = computed(() => (drawing.value ? suggestPaper(drawing.value) : null))
const unsaved = computed(() => editor.dirty && !editor.readOnly)
const scale = computed(() =>
  drawing.value
    ? t('editor.export.scale', {
        paper: paper.value,
        ratio: formatScale(printScale(drawing.value, paper.value, orientation.value)),
      })
    : '',
)

watch(open, (isOpen) => {
  if (!isOpen) return
  error.value = null
  if (suggestion.value) {
    paper.value = suggestion.value.paper
    orientation.value = suggestion.value.orientation
  }
})

function close() {
  open.value = false
}

/** Exports the saved version as it is now. */
async function exportSaved() {
  const content = editor.savedContent
  const panelId = editor.panelId
  if (!content || panelId === null || outdated.value) return
  working.value = true
  error.value = null
  try {
    const file = await exportPanelPdf(
      {
        panelId,
        panelName: editor.name,
        version: editor.baseVersion,
        content,
        shortCircuits: editor.savedShortCircuits,
        paper: paper.value,
        orientation: orientation.value,
      },
      t,
    )
    if (editor.panelId !== panelId) return // another panel was opened meanwhile
    downloadPdf(file)
    ctx.say(t('editor.export.done', { name: file.filename }))
    close()
  } catch (e) {
    if (editor.panelId !== panelId) return
    if (e instanceof ApiError && (e.status === 409 || e.type === 'panel_version_conflict')) {
      emit('conflict', e.currentVersion)
      close()
    } else {
      error.value = describeExportError(e, t)
    }
  } finally {
    working.value = false
  }
}

async function saveAndExport() {
  const panelId = editor.panelId
  working.value = true
  error.value = null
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
  if (editor.conflict) close()
  else error.value = t('editor.export.saveFailed')
}
</script>

<template>
  <v-dialog
    v-model="open"
    max-width="30rem"
    :persistent="working"
    aria-labelledby="export-pdf-title"
  >
    <v-card>
      <v-card-title id="export-pdf-title" class="text-wrap">
        {{ t('editor.export.title') }}
      </v-card-title>
      <v-card-text>
        <v-radio-group v-model="paper" inline :label="t('editor.export.paper')">
          <v-radio v-for="p in PDF_PAPERS" :key="p" :label="p" :value="p" />
        </v-radio-group>
        <v-radio-group v-model="orientation" inline :label="t('editor.export.orientation')">
          <v-radio
            v-for="o in PDF_ORIENTATIONS"
            :key="o"
            :label="t(`editor.export.${o}`)"
            :value="o"
          />
        </v-radio-group>
        <p class="text-medium-emphasis" data-testid="export-scale">{{ scale }}</p>
        <p v-if="suggestion?.paper === 'A3'" class="text-medium-emphasis">
          {{ t('editor.export.suggestA3') }}
        </p>
        <v-alert
          v-if="unsaved"
          type="warning"
          variant="tonal"
          density="compact"
          class="mt-3"
          data-testid="export-unsaved"
        >
          {{ t('editor.export.unsaved') }}
        </v-alert>
        <v-alert v-if="outdated" type="info" variant="tonal" density="compact" class="mt-3">
          {{ editor.readOnly ? t('editor.export.outdatedReadOnly') : t('editor.export.outdated') }}
        </v-alert>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">
          {{ error }}
        </v-alert>
        <p v-if="working" role="status" class="mt-3">{{ t('editor.export.working') }}</p>
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <v-btn type="button" :disabled="working" @click="close">{{ t('common.cancel') }}</v-btn>
        <v-btn
          v-if="!outdated || editor.readOnly"
          type="button"
          :disabled="working || outdated"
          :color="unsaved ? undefined : 'primary'"
          :variant="unsaved ? 'tonal' : 'flat'"
          @click="exportSaved"
        >
          {{ unsaved ? t('editor.export.exportSaved') : t('editor.export.export') }}
        </v-btn>
        <v-btn
          v-if="unsaved"
          type="button"
          color="primary"
          variant="flat"
          :disabled="working || !editor.canSave"
          @click="saveAndExport"
        >
          {{ t('editor.export.saveAndExport') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
