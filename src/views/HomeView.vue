<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mdiExport } from '@mdi/js'
import { RouterLink } from 'vue-router'
import PanelNameForm from '@/components/PanelNameForm.vue'
import PanelPagination from '@/components/PanelPagination.vue'
import { describeFailure } from '@/composables/panelFile'
import { usePanelFileStore } from '@/stores/panelFile'
import { useAsyncForm } from '@/composables/useAsyncForm'
import { useLocale } from '@/composables/useLocale'
import { formatDateTime } from '@/domain/panelContent'
import { t } from '@/i18n'
import { usePanelsStore } from '@/stores/panels'

const panels = usePanelsStore()
const { locale } = useLocale()
const { pending, message, run } = useAsyncForm()
const loaded = ref(false)
const renamingId = ref<string | null>(null)

// Import and export are started from the app menu; this page shows what they report.
const files = usePanelFileStore()
const importErrors = computed(() => files.importErrors)
const bulkImported = computed(() => files.bulkResult?.filter((e) => e.status === 'imported') ?? [])
const bulkFailed = computed(() => files.bulkResult?.filter((e) => e.status === 'failed') ?? [])
/** Above this many imported entries the list is collapsed behind a toggle. */
const COLLAPSE_IMPORTED_ABOVE = 20
const showImported = ref(false)
const importedVisible = computed(
  () => bulkImported.value.length <= COLLAPSE_IMPORTED_ABOVE || showImported.value,
)

onMounted(async () => {
  await run(() => panels.loadList(1))
  loaded.value = true
})
// reports of this visit do not come back on the next one
onBeforeUnmount(() => files.clearAll())

// an import finished while this page is open: show the new panels
watch(
  () => files.importing,
  (now, before) => {
    if (before && !now) {
      showImported.value = false
      void run(() => panels.refreshList())
    }
  },
)

function changePage(page: number) {
  void run(() => panels.loadList(page))
}

async function remove(id: string, name: string) {
  if (!window.confirm(t('panels.moveToTrashConfirm', { name }))) return
  const moved = await run(async () => {
    await panels.moveToTrash(id)
    return true
  })
  if (moved) await run(() => panels.refreshList())
}
</script>

<template>
  <main class="wide">
    <h1>{{ t('panels.myPanels') }}</h1>
    <p class="text-medium-emphasis mb-2">{{ t('panels.file.importHint') }}</p>
    <p v-if="files.progress && files.progress.total > 1" role="status" class="mb-2">
      {{ t('panels.file.importing', files.progress) }}
    </p>
    <v-alert
      v-if="files.imported"
      :type="files.imported.shortCircuits > 0 ? 'warning' : 'success'"
      variant="tonal"
      density="compact"
      class="mb-3"
      role="status"
    >
      {{
        files.imported.shortCircuits > 0
          ? t('panels.file.importedShortCircuits', {
              name: files.imported.name,
              n: files.imported.shortCircuits,
            })
          : t('panels.file.imported', { name: files.imported.name })
      }}
      <RouterLink :to="{ name: 'panel', params: { id: files.imported.id } }">{{
        t('panels.file.open')
      }}</RouterLink>
    </v-alert>
    <v-alert
      v-if="files.bulkResult"
      :type="bulkFailed.length > 0 ? 'warning' : 'success'"
      variant="tonal"
      density="compact"
      class="mb-3"
      closable
      data-testid="bulk-result"
      @click:close="files.clearImport()"
    >
      <p role="status">
        {{ t('panels.file.summary', { imported: bulkImported.length, failed: bulkFailed.length }) }}
      </p>
      <ul>
        <li v-for="(entry, i) in bulkFailed" :key="`f${i}`">
          <template v-if="entry.status === 'failed'">
            {{ t('panels.file.failedEntry', { file: entry.file }) }}
            <ul>
              <li v-for="(line, j) in describeFailure(entry.reason)" :key="j">{{ line }}</li>
            </ul>
          </template>
        </li>
      </ul>
      <v-btn
        v-if="bulkImported.length > COLLAPSE_IMPORTED_ABOVE"
        type="button"
        variant="text"
        size="small"
        :aria-expanded="showImported"
        data-testid="bulk-toggle-imported"
        @click="showImported = !showImported"
      >
        {{ t('panels.file.showImported', { n: bulkImported.length }) }}
      </v-btn>
      <ul v-if="importedVisible">
        <li v-for="(entry, i) in bulkImported" :key="`i${i}`">
          <template v-if="entry.status === 'imported'">
            {{
              entry.shortCircuits > 0
                ? t('panels.file.importedEntryShortCircuits', {
                    file: entry.file,
                    name: entry.name,
                    n: entry.shortCircuits,
                  })
                : t('panels.file.importedEntry', { file: entry.file, name: entry.name })
            }}
            <RouterLink :to="{ name: 'panel', params: { id: entry.panelId } }">{{
              t('panels.file.open')
            }}</RouterLink>
          </template>
        </li>
      </ul>
    </v-alert>
    <v-alert
      v-if="importErrors.length > 0"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
    >
      <p>{{ t('panels.file.importFailed') }}</p>
      <ul>
        <li v-for="(line, i) in importErrors" :key="i">{{ line }}</li>
      </ul>
    </v-alert>
    <v-alert
      v-if="files.notice"
      type="success"
      variant="tonal"
      density="compact"
      class="mb-3"
      role="status"
    >
      {{ files.notice }}
    </v-alert>
    <v-alert
      v-if="files.skippedNotice"
      type="info"
      variant="tonal"
      density="compact"
      class="mb-3"
      role="status"
    >
      {{ files.skippedNotice }}
    </v-alert>
    <v-alert
      v-if="files.errors.length > 0"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
    >
      <ul>
        <li v-for="(line, i) in files.errors" :key="i">{{ line }}</li>
      </ul>
    </v-alert>

    <v-alert v-if="message" type="error" variant="tonal" density="compact" class="mb-3">
      {{ message }}
    </v-alert>

    <p v-if="!loaded && pending">{{ t('common.loading') }}</p>
    <p v-else-if="loaded && panels.items.length === 0 && !message">
      {{ t('panels.home.empty') }}
    </p>
    <v-list v-else lines="one" border rounded class="panel-list">
      <v-list-item v-for="panel in panels.items" :key="panel.id">
        <PanelNameForm
          v-if="renamingId === panel.id"
          :label="t('panels.newName')"
          :submit-label="t('common.save')"
          :initial="panel.name"
          :action="(name: string) => panels.rename(panel.id, name)"
          cancellable
          @done="renamingId = null"
          @cancel="renamingId = null"
        />
        <div v-else class="d-flex flex-wrap align-center ga-4">
          <RouterLink :to="{ name: 'panel', params: { id: panel.id } }">{{
            panel.name
          }}</RouterLink>
          <small class="text-medium-emphasis">{{
            t('panels.home.updated', { date: formatDateTime(panel.updatedAt, locale) })
          }}</small>
          <span class="d-flex flex-wrap ga-2 align-center ms-auto">
            <v-btn type="button" @click="renamingId = panel.id">
              {{ t('common.rename') }}
            </v-btn>
            <v-btn
              type="button"
              :prepend-icon="mdiExport"
              :loading="files.busyId === panel.id"
              :disabled="files.busy"
              @click="files.exportPanel(panel.id, panel.name)"
            >
              {{ t('panels.file.export') }}
            </v-btn>
            <v-btn type="button" :disabled="pending" @click="remove(panel.id, panel.name)">
              {{ t('common.delete') }}
            </v-btn>
          </span>
        </div>
      </v-list-item>
    </v-list>

    <PanelPagination :page="panels.page" :pages="panels.pages" @change="changePage" />
  </main>
</template>
