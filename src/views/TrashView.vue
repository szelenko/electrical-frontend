<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { mdiExport } from '@mdi/js'
import { storeToRefs } from 'pinia'
import PanelNameForm from '@/components/PanelNameForm.vue'
import PanelPagination from '@/components/PanelPagination.vue'
import { panelsApi } from '@/api/panels'
import { describeError } from '@/api/errorMessages'
import { ApiError } from '@/api/problem'
import { useAsyncForm } from '@/composables/useAsyncForm'
import { useLocale } from '@/composables/useLocale'
import { formatDateTime } from '@/domain/panelContent'
import { t } from '@/i18n'
import { usePanelFileStore } from '@/stores/panelFile'
import { usePanelsStore } from '@/stores/panels'

const panels = usePanelsStore()
const { locale } = useLocale()
const { pending, error, message, run } = useAsyncForm()
const fileStore = usePanelFileStore()
const { busyId, notice: exportNotice, errors: exportErrors } = storeToRefs(fileStore)
const { exportPanel } = fileStore
const loaded = ref(false)
const emptying = ref(false)
const emptied = ref<{ n: number; partial: boolean } | null>(null)
const emptyFailure = ref('')
const cancelButton = ref<{ $el: HTMLElement } | null>(null)
const renamingId = ref<string | null>(null)

onMounted(async () => {
  await run(() => panels.loadTrash(1))
  loaded.value = true
})

// export notices of this visit do not come back on the next one
onBeforeUnmount(() => fileStore.clearAll())

/** The dialog opens with the safe button focused. */
async function focusCancel() {
  await nextTick()
  cancelButton.value?.$el.focus()
}

async function emptyTrash() {
  emptied.value = null
  emptyFailure.value = ''
  const result = await run(() => panelsApi.emptyTrash())
  emptying.value = false
  try {
    if (result) {
      if (result.error)
        emptyFailure.value =
          result.error instanceof ApiError
            ? describeError(result.error, t)
            : t('errors.api.default')
      // a partial run is reported with the count; an untouched trash on a failure shows only the error
      if (result.remaining || result.deleted > 0 || !result.error) {
        emptied.value = { n: result.deleted, partial: result.remaining }
      }
    }
  } finally {
    // the list always reflects what is really left
    await run(() => panels.loadTrash(1))
  }
}

function changePage(page: number) {
  void run(() => panels.loadTrash(page))
}

async function afterMutation(mutation: () => Promise<void>) {
  const done = await run(async () => {
    await mutation()
    return true
  })
  if (done) await run(() => panels.refreshTrash())
}

function restore(id: string) {
  return afterMutation(() => panels.restore(id))
}

function removePermanently(id: string, name: string) {
  if (!window.confirm(t('panels.trash.deleteForeverConfirm', { name }))) return
  return afterMutation(() => panels.deletePermanently(id))
}
</script>

<template>
  <main class="wide">
    <h1>{{ t('panels.trash.title') }}</h1>

    <v-alert v-if="message" type="error" variant="tonal" density="compact" class="mb-3">
      {{ message }}
      <template v-if="error?.type === 'panel_name_conflict'">
        {{ t('panels.trash.renameHint') }}</template
      >
    </v-alert>

    <div v-if="panels.trashTotal > 0" class="mb-3">
      <v-btn
        type="button"
        color="error"
        :disabled="pending"
        data-testid="empty-trash"
        @click="emptying = true"
      >
        {{ t('panels.trash.emptyAction') }}
      </v-btn>
    </div>
    <v-alert
      v-if="emptyFailure"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
      data-testid="empty-trash-error"
    >
      {{ emptyFailure }}
    </v-alert>
    <v-alert
      v-if="emptied !== null"
      :type="emptied.partial ? 'warning' : 'success'"
      variant="tonal"
      density="compact"
      class="mb-3"
      closable
      :close-label="t('common.close')"
      role="status"
      data-testid="empty-trash-result"
      @click:close="emptied = null"
    >
      {{
        t(emptied.partial ? 'panels.trash.emptiedPartial' : 'panels.trash.emptied', {
          n: emptied.n,
        })
      }}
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

    <p v-if="!loaded && pending">{{ t('common.loading') }}</p>
    <p v-else-if="loaded && panels.trashItems.length === 0 && !message">
      {{ t('panels.trash.empty') }}
    </p>
    <v-list v-else lines="one" border rounded class="panel-list">
      <v-list-item v-for="panel in panels.trashItems" :key="panel.id">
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
          <strong>{{ panel.name }}</strong>
          <small v-if="panel.deletedAt" class="text-medium-emphasis">{{
            t('panels.trash.deleted', { date: formatDateTime(panel.deletedAt, locale) })
          }}</small>
          <span class="d-flex flex-wrap ga-2 align-center ms-auto">
            <v-btn type="button" :disabled="pending" @click="restore(panel.id)">
              {{ t('panels.trash.restore') }}
            </v-btn>
            <v-btn
              type="button"
              :prepend-icon="mdiExport"
              :loading="busyId === panel.id"
              :disabled="busyId !== null"
              @click="exportPanel(panel.id, panel.name, true)"
            >
              {{ t('panels.file.export') }}
            </v-btn>
            <v-btn type="button" @click="renamingId = panel.id">
              {{ t('common.rename') }}
            </v-btn>
            <v-btn
              type="button"
              :disabled="pending"
              @click="removePermanently(panel.id, panel.name)"
            >
              {{ t('panels.trash.deleteForever') }}
            </v-btn>
          </span>
        </div>
      </v-list-item>
    </v-list>

    <v-dialog
      v-model="emptying"
      :persistent="pending"
      max-width="28rem"
      role="alertdialog"
      aria-labelledby="empty-trash-title"
      @after-enter="focusCancel"
    >
      <v-card data-testid="empty-trash-dialog">
        <v-card-title id="empty-trash-title" class="text-wrap">
          {{ t('panels.trash.emptyConfirmTitle') }}
        </v-card-title>
        <v-card-text>{{ t('panels.trash.emptyConfirm', { n: panels.trashTotal }) }}</v-card-text>
        <v-card-actions class="flex-wrap">
          <v-spacer />
          <v-btn
            ref="cancelButton"
            type="button"
            :disabled="pending"
            data-testid="empty-trash-cancel"
            @click="emptying = false"
          >
            {{ t('common.cancel') }}
          </v-btn>
          <v-btn
            type="button"
            color="error"
            variant="flat"
            :loading="pending"
            data-testid="empty-trash-confirm"
            @click="emptyTrash"
          >
            {{ t('panels.trash.emptyAction') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <PanelPagination :page="panels.trashPage" :pages="panels.trashPages" @change="changePage" />
  </main>
</template>
