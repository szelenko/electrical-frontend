<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { mdiCheck, mdiChevronRight } from '@mdi/js'
import AppearanceOptions from '@/components/AppearanceOptions.vue'
import { REPO_FRONTEND } from '@/appLinks'
import { useLocale } from '@/composables/useLocale'
import { openHelp } from '@/help'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { useEditorActionsStore } from '@/stores/editorActions'
import { usePanelEditorStore } from '@/stores/panelEditor'
import { usePanelFileStore } from '@/stores/panelFile'

export type MenuSection = 'file' | 'settings' | 'help'
/** Actions the menu bar performs (they need its dialogs, file pickers and navigation). */
export type MenuAction = 'new' | 'save' | 'saveAs' | 'import' | 'exportAll' | 'restore' | 'about'

/** The items of one menu section; shared by the three menu buttons and the compact (hamburger) menu. */
const props = defineProps<{ section: MenuSection }>()
const emit = defineEmits<{ action: [action: MenuAction] }>()

const auth = useAuthStore()
const route = useRoute()
const editor = usePanelEditorStore()
const editorActions = useEditorActionsStore()
const files = usePanelFileStore()
const { locale, locales, chooseLocale } = useLocale()

/** Mac shows ⌘ for the platform key. */
const mac = /mac|iphone|ipad/i.test(navigator.platform)
function shortcut(key: string, shift = false) {
  return {
    label: mac ? `${shift ? '⇧' : ''}⌘${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`,
    aria: `${mac ? 'Meta' : 'Control'}+${shift ? 'Shift+' : ''}${key}`,
  }
}
const saveKeys = shortcut('S')
const saveAsKeys = shortcut('S', true)
const openKeys = shortcut('O')
const canSaveAs = computed(
  () => editor.content !== null && !editor.readOnly && !editor.saving && !editor.loading,
)
const settingsDisabled = computed(() => auth.status === 'unknown')
</script>

<template>
  <v-list v-if="props.section === 'file'" density="compact">
    <v-list-item
      :title="t('menu.new')"
      :disabled="files.busy"
      data-testid="menu-file-new"
      @click="emit('action', 'new')"
    />
    <template v-if="editorActions.actions">
      <v-list-item
        :title="editor.saving ? t('panels.view.saving') : t('menu.save')"
        :subtitle="editor.conflict ? t('panels.view.conflictSaveTitle') : undefined"
        :disabled="!editor.canSave"
        :aria-keyshortcuts="saveKeys.aria"
        data-testid="menu-file-save"
        @click="emit('action', 'save')"
      >
        <template #append
          ><span class="shortcut">{{ saveKeys.label }}</span></template
        >
      </v-list-item>
      <v-list-item
        :title="t('menu.saveAs')"
        :disabled="!canSaveAs"
        :aria-keyshortcuts="saveAsKeys.aria"
        data-testid="menu-file-save-as"
        @click="emit('action', 'saveAs')"
      >
        <template #append
          ><span class="shortcut">{{ saveAsKeys.label }}</span></template
        >
      </v-list-item>
    </template>
    <v-divider />
    <v-list-item
      :title="t('menu.import')"
      :disabled="files.busy"
      :aria-keyshortcuts="openKeys.aria"
      data-testid="menu-file-import"
      @click="emit('action', 'import')"
    >
      <template #append
        ><span class="shortcut">{{ openKeys.label }}</span></template
      >
    </v-list-item>
    <v-list-item
      :title="t('menu.backup')"
      :append-icon="mdiChevronRight"
      data-testid="menu-file-backup"
    >
      <v-menu activator="parent" submenu location="end">
        <v-list density="compact">
          <v-list-item
            :title="t('panels.file.exportAll')"
            :disabled="files.busy"
            data-testid="menu-file-export-all"
            @click="emit('action', 'exportAll')"
          />
          <v-list-item
            :title="t('menu.restore')"
            :disabled="files.busy"
            data-testid="menu-file-restore"
            @click="emit('action', 'restore')"
          />
        </v-list>
      </v-menu>
    </v-list-item>
    <v-divider />
    <v-list-item
      v-if="route.name !== 'home'"
      :title="t('menu.panels')"
      :to="{ name: 'home' }"
      data-testid="menu-file-panels"
    />
    <v-list-item
      v-if="route.name !== 'trash'"
      :title="t('menu.trash')"
      :to="{ name: 'trash' }"
      data-testid="menu-file-trash"
    />
  </v-list>

  <v-list v-else-if="props.section === 'settings'" density="compact">
    <v-list-item
      :title="t('menu.language')"
      :append-icon="mdiChevronRight"
      :disabled="settingsDisabled"
      data-testid="menu-settings-language"
    >
      <v-menu activator="parent" submenu location="end">
        <v-list density="compact">
          <v-list-item
            v-for="l in locales"
            :key="l"
            :title="t(`common.languages.${l}`)"
            :active="l === locale"
            :append-icon="l === locale ? mdiCheck : undefined"
            :aria-current="l === locale ? 'true' : undefined"
            :data-testid="`menu-language-${l}`"
            @click="chooseLocale(l)"
          />
        </v-list>
      </v-menu>
    </v-list-item>
    <v-list-item
      :title="t('menu.appearance')"
      :append-icon="mdiChevronRight"
      :disabled="settingsDisabled"
      data-testid="menu-settings-appearance"
    >
      <v-menu activator="parent" submenu location="end" :close-on-content-click="false">
        <AppearanceOptions />
      </v-menu>
    </v-list-item>
    <v-list-item
      v-if="auth.isAuthenticated"
      :title="t('menu.account')"
      :to="{ name: 'account' }"
      data-testid="menu-settings-account"
    />
  </v-list>

  <v-list v-else density="compact">
    <v-list-item
      :title="t('menu.docs')"
      aria-keyshortcuts="F1"
      data-testid="menu-help-docs"
      @click="openHelp(locale)"
    >
      <template #append><span class="shortcut">F1</span></template>
    </v-list-item>
    <v-list-item
      :title="t('menu.repo')"
      :href="REPO_FRONTEND"
      target="_blank"
      rel="noopener noreferrer"
      data-testid="menu-help-repo"
    />
    <v-list-item
      :title="t('menu.about')"
      data-testid="menu-help-about"
      @click="emit('action', 'about')"
    />
  </v-list>
</template>

<style scoped>
.shortcut {
  margin-inline-start: 1.5rem;
  font-size: 0.75rem;
  opacity: 0.7;
}
</style>
