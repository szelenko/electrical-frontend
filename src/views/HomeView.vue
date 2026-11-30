<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { mdiExport, mdiImport } from '@mdi/js'
import { RouterLink, useRouter } from 'vue-router'
import PanelNameForm from '@/components/PanelNameForm.vue'
import PanelPagination from '@/components/PanelPagination.vue'
import {
  describeFailure,
  describeFileError,
  importFiles,
  usePanelFileExport,
  type ImportEntry,
} from '@/composables/panelFile'
import { panelsApi } from '@/api/panels'
import { useAsyncForm } from '@/composables/useAsyncForm'
import { useLocale } from '@/composables/useLocale'
import { formatDateTime } from '@/domain/panelContent'
import { t } from '@/i18n'
import { usePanelsStore } from '@/stores/panels'

const panels = usePanelsStore()
const { locale } = useLocale()
const router = useRouter()
const { pending, message, run } = useAsyncForm()
const loaded = ref(false)
const creating = ref(false)
const renamingId = ref<string | null>(null)

const {
  busyId,
  notice: exportNotice,
  errors: exportErrors,
  exportingAll,
  skippedNotice,
  exportPanel,
  exportAll,
  clear: clearExport,
} = usePanelFileExport()
const fileInput = ref<HTMLInputElement | null>(null)
const importing = ref(false)
const imported = ref<{ id: string; name: string; shortCircuits: number } | null>(null)
const importError = ref<{ error: unknown } | null>(null)
const importErrors = computed(() =>
  importError.value ? describeFileError(importError.value.error) : [],
)
const progress = ref<{ done: number; total: number } | null>(null)
const bulkResult = ref<ImportEntry[] | null>(null)
const bulkImported = computed(() => bulkResult.value?.filter((e) => e.status === 'imported') ?? [])
const bulkFailed = computed(() => bulkResult.value?.filter((e) => e.status === 'failed') ?? [])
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

async function createPanel(name: string) {
  const panel = await panels.create(name)
  await router.push({ name: 'panel', params: { id: panel.id } })
}

async function importSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = '' // the same file can be chosen again
  const [first] = files
  if (!first || importing.value || exportingAll.value || busyId.value !== null) return
  importing.value = true
  clearExport()
  imported.value = null
  importError.value = null
  bulkResult.value = null
  showImported.value = false
  progress.value = null
  try {
    if (files.length === 1 && first.name.toLowerCase().endsWith('.json')) {
      try {
        const panel = await panelsApi.importFile(first, locale.value)
        imported.value = {
          id: panel.id,
          name: panel.name,
          shortCircuits: panel.shortCircuits.length,
        }
        await run(() => panels.refreshList())
      } catch (e) {
        importError.value = { error: e }
      }
    } else {
      bulkResult.value = await importFiles(files, locale.value, (done, total) => {
        progress.value = { done, total }
      })
      await run(() => panels.refreshList())
    }
  } finally {
    importing.value = false
    progress.value = null
  }
}

function startExport(id: string, name: string) {
  clearImport()
  void exportPanel(id, name)
}

function startExportAll() {
  clearImport()
  void exportAll()
}

function clearImport() {
  imported.value = null
  importError.value = null
  bulkResult.value = null
}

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
    <nav class="d-flex flex-wrap ga-3 align-center mb-2" :aria-label="t('common.navigation')">
      <v-btn v-if="!creating" type="button" @click="creating = true">
        {{ t('panels.home.create') }}
      </v-btn>
      <v-btn
        type="button"
        :prepend-icon="mdiImport"
        :loading="importing"
        :disabled="importing || exportingAll || busyId !== null"
        @click="fileInput?.click()"
      >
        {{
          progress && progress.total > 1
            ? t('panels.file.importing', progress)
            : t('panels.file.import')
        }}
      </v-btn>
      <v-btn
        type="button"
        :prepend-icon="mdiExport"
        :loading="exportingAll"
        :disabled="importing || exportingAll || busyId !== null || panels.items.length === 0"
        data-testid="export-all"
        @click="startExportAll"
      >
        {{ t('panels.file.exportAll') }}
      </v-btn>
      <input
        ref="fileInput"
        type="file"
        accept=".json,.zip,application/json,application/zip"
        multiple
        hidden
        data-testid="import-input"
        @change="importSelected"
      />
      <RouterLink :to="{ name: 'trash' }">{{ t('panels.home.trash') }}</RouterLink>
      <RouterLink :to="{ name: 'account' }">{{ t('panels.home.account') }}</RouterLink>
    </nav>

    <PanelNameForm
      v-if="creating"
      :label="t('panels.home.nameLabel')"
      :submit-label="t('panels.home.createSubmit')"
      :action="createPanel"
      cancellable
      @cancel="creating = false"
    />

    <p class="text-medium-emphasis mb-2">{{ t('panels.file.importHint') }}</p>
    <v-alert
      v-if="imported"
      :type="imported.shortCircuits > 0 ? 'warning' : 'success'"
      variant="tonal"
      density="compact"
      class="mb-3"
      role="status"
    >
      {{
        imported.shortCircuits > 0
          ? t('panels.file.importedShortCircuits', {
              name: imported.name,
              n: imported.shortCircuits,
            })
          : t('panels.file.imported', { name: imported.name })
      }}
      <RouterLink :to="{ name: 'panel', params: { id: imported.id } }">{{
        t('panels.file.open')
      }}</RouterLink>
    </v-alert>
    <v-alert
      v-if="bulkResult"
      :type="bulkFailed.length > 0 ? 'warning' : 'success'"
      variant="tonal"
      density="compact"
      class="mb-3"
      closable
      data-testid="bulk-result"
      @click:close="bulkResult = null"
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
      v-if="exportNotice"
      type="success"
      variant="tonal"
      density="compact"
      class="mb-3"
      role="status"
    >
      {{ exportNotice }}
    </v-alert>
    <v-alert
      v-if="skippedNotice"
      type="info"
      variant="tonal"
      density="compact"
      class="mb-3"
      role="status"
    >
      {{ skippedNotice }}
    </v-alert>
    <v-alert
      v-if="exportErrors.length > 0"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
    >
      <ul>
        <li v-for="(line, i) in exportErrors" :key="i">{{ line }}</li>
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
              :loading="busyId === panel.id"
              :disabled="busyId !== null || exportingAll"
              @click="startExport(panel.id, panel.name)"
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
