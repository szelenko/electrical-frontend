import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { panelsApi } from '@/api/panels'
import {
  describeFileError,
  downloadPanelFile,
  importFiles,
  saveBlob,
  type ImportEntry,
} from '@/composables/panelFile'
import type { MessageKey, TranslateParams } from '@/domain/translate'
import { t } from '@/i18n'

interface Message {
  key: MessageKey
  params?: TranslateParams
}

type ImportedPanel = { id: string; name: string; shortCircuits: number }

/**
 * Import / export of panel files, shared by the app menu (which starts them from any page) and the
 * pages that show the outcome (home: import report; home and trash: export notices). Messages are
 * stored as keys / raw errors and translated in computeds, so they follow the language switcher.
 */
export const usePanelFileStore = defineStore('panelFile', () => {
  // export
  const busyId = ref<string | null>(null)
  const exportingAll = ref(false)
  const noticeMessage = ref<Message | null>(null)
  const skipped = ref(0)
  const failure = ref<{ headline: MessageKey; error: unknown; trashed: boolean } | null>(null)
  // import
  const importing = ref(false)
  const imported = ref<ImportedPanel | null>(null)
  const importError = ref<{ error: unknown } | null>(null)
  const progress = ref<{ done: number; total: number } | null>(null)
  const bulkResult = ref<ImportEntry[] | null>(null)

  const busy = computed(() => importing.value || exportingAll.value || busyId.value !== null)
  const notice = computed(() =>
    noticeMessage.value ? t(noticeMessage.value.key, noticeMessage.value.params) : '',
  )
  const skippedNotice = computed(() =>
    skipped.value > 0 ? t('panels.file.skipped', { n: skipped.value }) : '',
  )
  const errors = computed(() =>
    failure.value
      ? [
          t(failure.value.headline),
          ...describeFileError(failure.value.error, { trashed: failure.value.trashed }),
        ]
      : [],
  )
  const importErrors = computed(() =>
    importError.value ? describeFileError(importError.value.error) : [],
  )

  /** Drops every export notice and error (an import is starting). */
  function clear() {
    noticeMessage.value = null
    skipped.value = 0
    failure.value = null
  }

  /** Drops the import report. */
  function clearImport() {
    imported.value = null
    importError.value = null
    bulkResult.value = null
  }

  /** Drops every report (a page is left); does nothing while an operation is in flight, whose result must still arrive. */
  function clearAll() {
    if (busy.value) return
    clear()
    clearImport()
  }

  async function exportPanel(id: string, name: string, trashed = false) {
    if (busy.value) return
    busyId.value = id
    clear()
    clearImport()
    try {
      noticeMessage.value = {
        key: 'panels.file.exported',
        params: { name: await downloadPanelFile(id, name) },
      }
    } catch (e) {
      failure.value = { headline: 'panels.file.exportFailed', error: e, trashed }
    } finally {
      busyId.value = null
    }
  }

  /** Downloads every active panel as one archive. */
  async function exportAll() {
    if (busy.value) return
    exportingAll.value = true
    clear()
    clearImport()
    try {
      const archive = await panelsApi.exportAll()
      saveBlob(archive)
      noticeMessage.value = { key: 'panels.file.exportedAll', params: { name: archive.filename } }
      skipped.value = archive.skipped
    } catch (e) {
      failure.value = { headline: 'panels.file.exportAllFailed', error: e, trashed: false }
    } finally {
      exportingAll.value = false
    }
  }

  /**
   * Imports the chosen files: one `.json` through the single import (its own report), anything
   * else (an archive restore) through the bulk import. The caller reloads the panel list when
   * `importing` turns false again.
   */
  async function importSelected(files: File[], locale: string) {
    const [first] = files
    if (!first || busy.value) return
    importing.value = true
    clear()
    clearImport()
    progress.value = null
    try {
      if (files.length === 1 && first.name.toLowerCase().endsWith('.json')) {
        try {
          const panel = await panelsApi.importFile(first, locale)
          imported.value = {
            id: panel.id,
            name: panel.name,
            shortCircuits: panel.shortCircuits.length,
          }
        } catch (e) {
          importError.value = { error: e }
        }
      } else {
        bulkResult.value = await importFiles(files, locale, (done, total) => {
          progress.value = { done, total }
        })
      }
    } finally {
      importing.value = false
      progress.value = null
    }
  }

  return {
    busyId,
    exportingAll,
    importing,
    imported,
    importError,
    progress,
    bulkResult,
    busy,
    notice,
    skippedNotice,
    errors,
    importErrors,
    clear,
    clearImport,
    clearAll,
    exportPanel,
    exportAll,
    importSelected,
  }
})
