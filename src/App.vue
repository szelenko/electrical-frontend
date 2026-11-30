<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useDisplay } from 'vuetify'
import { mdiHelpCircleOutline, mdiViewDashboardOutline } from '@mdi/js'
import AppFooter from '@/components/AppFooter.vue'
import AppearanceMenu from '@/components/AppearanceMenu.vue'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import { localeNotSaved } from '@/composables/localeNotice'
import { useAppTheme } from '@/composables/useAppTheme'
import { openHelp } from '@/help'
import { i18n, t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const { notSaved: themeNotSaved } = useAppTheme()
const { smAndDown } = useDisplay()
const showMyPanels = computed(() => auth.isAuthenticated && route.name !== 'home')

function showHelp() {
  openHelp(i18n.global.locale.value)
}

/** F1 opens the user guide instead of the browser's own help; it has no text meaning, so it works everywhere. */
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'F1' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
  e.preventDefault()
  if (!e.repeat) showHelp()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <v-app>
    <v-app-bar :height="64" flat border="b">
      <v-app-bar-title class="app-title d-none d-sm-flex">{{ t('app.title') }}</v-app-bar-title>
      <v-btn
        v-if="showMyPanels"
        :to="{ name: 'home' }"
        variant="text"
        class="my-panels"
        :icon="smAndDown ? mdiViewDashboardOutline : undefined"
        :title="t('panels.myPanels')"
        :aria-label="t('panels.myPanels')"
        :text="smAndDown ? undefined : t('panels.myPanels')"
      />
      <v-spacer />
      <!-- the editor toolbar (lg and up) is teleported here -->
      <div id="app-header-center" class="header-center-slot"></div>
      <v-spacer />
      <!-- editor views teleport their actions here -->
      <div id="app-header-actions" class="header-actions-slot"></div>
      <v-btn
        :icon="mdiHelpCircleOutline"
        variant="text"
        :title="t('help.open')"
        :aria-label="t('help.open')"
        data-testid="help-button"
        @click="showHelp"
      />
      <LanguageSwitcher />
      <AppearanceMenu />
    </v-app-bar>
    <!-- a div: the views own the single <main> landmark -->
    <v-main tag="div">
      <!-- profile-save notices: in the flow under the app bar, they push the page down while shown -->
      <div v-if="localeNotSaved || themeNotSaved" class="save-notices">
        <v-alert
          v-if="localeNotSaved"
          type="error"
          variant="tonal"
          density="compact"
          closable
          :close-label="t('common.close')"
          data-testid="locale-not-saved"
          @click:close="localeNotSaved = false"
        >
          {{ t('app.localeNotSaved') }}
        </v-alert>
        <v-alert
          v-if="themeNotSaved"
          type="error"
          variant="tonal"
          density="compact"
          closable
          :close-label="t('common.close')"
          data-testid="theme-not-saved"
          @click:close="themeNotSaved = false"
        >
          {{ t('app.themeNotSaved') }}
        </v-alert>
      </div>
      <RouterView />
    </v-main>
    <AppFooter />
  </v-app>
</template>

<style scoped>
.app-title {
  font-size: 1rem;
  min-width: 0;
  flex: 0 1 auto;
}
.header-center-slot {
  display: flex;
  align-items: center;
  min-width: 0;
}
.header-actions-slot {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  margin-inline: 0.5rem;
}
@media (max-width: 599px) {
  /* 360 px: the language select is narrowed so the editor actions and the menus all fit */
  :deep(.locale-select) {
    flex-basis: 6rem;
  }
  .header-actions-slot {
    margin-inline: 0.25rem;
  }
}
.save-notices {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.5rem 1rem 0;
}
.save-notices > * {
  /* not full width: an open header menu (appearance) must not cover the close button */
  align-self: flex-start;
  max-width: min(36rem, 100%);
}
</style>
