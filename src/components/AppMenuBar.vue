<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { mdiChevronRight, mdiMenu } from '@mdi/js'
import AboutDialog from '@/components/AboutDialog.vue'
import AppMenuList, { type MenuAction, type MenuSection } from '@/components/AppMenuList.vue'
import PanelNameForm from '@/components/PanelNameForm.vue'
import { localeNotSaved } from '@/composables/localeNotice'
import { useLocale } from '@/composables/useLocale'
import { t } from '@/i18n'
import { isLetterKey } from '@/keyMatch'
import { useAuthStore } from '@/stores/auth'
import { useEditorActionsStore } from '@/stores/editorActions'
import { usePanelEditorStore } from '@/stores/panelEditor'
import { usePanelFileStore } from '@/stores/panelFile'
import { usePanelsStore } from '@/stores/panels'

/**
 * The application menu in the app bar: File (signed in only), Settings and Help; one hamburger
 * menu with the same three submenus on narrow screens. It also owns the shortcuts Ctrl/Cmd+S,
 * Ctrl/Cmd+Shift+S and Ctrl/Cmd+O.
 */
const auth = useAuthStore()
const router = useRouter()
const panels = usePanelsStore()
const editor = usePanelEditorStore()
const editorActions = useEditorActionsStore()
const files = usePanelFileStore()
const { locale } = useLocale()
const { smAndDown } = useDisplay()

const creating = ref(false)
const about = ref(false)
const importInput = ref<HTMLInputElement | null>(null)
const restoreInput = ref<HTMLInputElement | null>(null)

const sections: { id: MenuSection; label: () => string }[] = [
  { id: 'file', label: () => t('menu.file') },
  { id: 'settings', label: () => t('menu.settings') },
  { id: 'help', label: () => t('menu.help') },
]
function visible(section: MenuSection): boolean {
  return section !== 'file' || auth.isAuthenticated
}

// a notice from a signed-in session must not outlive it
watch(
  () => auth.status,
  (status) => {
    if (status !== 'authenticated') localeNotSaved.value = false
  },
)

/** Import and export results are shown on the home page: go there first (the editor's leave guard applies). */
async function goHome(): Promise<boolean> {
  if (router.currentRoute.value.name === 'home') return true
  return (await router.push({ name: 'home' })) === undefined
}

async function createPanel(name: string) {
  const panel = await panels.create(name)
  await router.push({ name: 'panel', params: { id: panel.id } })
}

/** Something that leaves the open panel asks the unsaved-changes question first (the editor's own). */
async function confirmLeave(): Promise<boolean> {
  return (await editorActions.actions?.confirmLeave()) ?? true
}
function cancelLeave() {
  editorActions.actions?.cancelLeave()
}

async function openPicker(input: HTMLInputElement | null) {
  if (files.busy || !(await confirmLeave())) return
  input?.click()
}

async function pickFile(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = Array.from(input.files ?? [])
  input.value = '' // the same file can be chosen again
  if (picked.length === 0 || files.busy || !(await goHome())) return cancelLeave()
  await files.importSelected(picked, locale.value)
}

async function exportAll() {
  if (files.busy || !(await goHome())) return
  await files.exportAll()
}

async function startCreate() {
  if (files.busy || !(await confirmLeave())) return
  creating.value = true
}
// an abandoned dialog withdraws the approval given for it
watch(creating, (open) => {
  if (!open) cancelLeave()
})

function perform(action: MenuAction) {
  switch (action) {
    case 'new':
      void startCreate()
      break
    case 'save':
      void editorActions.actions?.save()
      break
    case 'saveAs':
      void editorActions.actions?.saveAs()
      break
    case 'import':
      void openPicker(importInput.value)
      break
    case 'restore':
      void openPicker(restoreInput.value)
      break
    case 'exportAll':
      void exportAll()
      break
    case 'about':
      about.value = true
      break
  }
}

/** A dialog or menu is open: the keys belong to it. */
function overlayOpen(): boolean {
  return document.querySelector('.v-overlay--active:not(.v-tooltip):not(.v-snackbar)') !== null
}

function onKeydown(e: KeyboardEvent) {
  if (!auth.isAuthenticated || !(e.ctrlKey || e.metaKey) || e.altKey) return
  if (isLetterKey(e, 's')) {
    if (!editorActions.actions) return // not in an editor: the browser's own "save page" stays
    e.preventDefault()
    if (e.repeat || overlayOpen() || editor.saving) return
    void (e.shiftKey ? editorActions.actions.saveAs() : editorActions.actions.save())
  } else if (isLetterKey(e, 'o') && !e.shiftKey) {
    e.preventDefault()
    if (e.repeat || overlayOpen() || files.busy) return
    void openPicker(importInput.value)
  }
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="app-menu-bar">
    <v-menu v-if="smAndDown">
      <template #activator="{ props: menuProps }">
        <v-btn
          v-bind="menuProps"
          :icon="mdiMenu"
          variant="text"
          :title="t('menu.compact')"
          :aria-label="t('menu.compact')"
          data-testid="menu-compact"
        />
      </template>
      <v-list density="compact">
        <template v-for="s in sections" :key="s.id">
          <v-list-item
            v-if="visible(s.id)"
            :title="s.label()"
            :append-icon="mdiChevronRight"
            :data-testid="`menu-compact-${s.id}`"
          >
            <v-menu activator="parent" submenu location="end">
              <AppMenuList :section="s.id" @action="perform" />
            </v-menu>
          </v-list-item>
        </template>
      </v-list>
    </v-menu>
    <template v-else>
      <template v-for="s in sections" :key="s.id">
        <v-menu v-if="visible(s.id)">
          <template #activator="{ props: menuProps }">
            <v-btn
              v-bind="menuProps"
              variant="text"
              :text="s.label()"
              :data-testid="`menu-${s.id}`"
            />
          </template>
          <AppMenuList :section="s.id" @action="perform" />
        </v-menu>
      </template>
    </template>

    <input
      ref="importInput"
      type="file"
      accept=".json,application/json"
      hidden
      tabindex="-1"
      data-testid="import-input"
      @change="pickFile"
      @cancel="cancelLeave"
    />
    <input
      ref="restoreInput"
      type="file"
      accept=".zip,application/zip"
      hidden
      tabindex="-1"
      data-testid="restore-input"
      @change="pickFile"
      @cancel="cancelLeave"
    />

    <v-dialog v-model="creating" max-width="28rem">
      <v-card :title="t('panels.home.create')" data-testid="new-panel-dialog">
        <v-card-text>
          <PanelNameForm
            :label="t('panels.home.nameLabel')"
            :submit-label="t('panels.home.createSubmit')"
            :action="createPanel"
            cancellable
            @done="creating = false"
            @cancel="creating = false"
          />
        </v-card-text>
      </v-card>
    </v-dialog>
    <AboutDialog v-model="about" />
  </div>
</template>

<style scoped>
.app-menu-bar {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
</style>
