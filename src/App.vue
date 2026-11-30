<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import AppMenuBar from '@/components/AppMenuBar.vue'
import { localeNotSaved } from '@/composables/localeNotice'
import { useAppTheme } from '@/composables/useAppTheme'
import { openHelp } from '@/help'
import { i18n, t } from '@/i18n'

const { notSaved: themeNotSaved } = useAppTheme()

/** F1 opens the user guide instead of the browser's own help; it has no text meaning, so it works everywhere. */
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'F1' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
  e.preventDefault()
  if (!e.repeat) openHelp(i18n.global.locale.value)
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <v-app>
    <v-app-bar :height="64" flat border="b">
      <AppMenuBar />
      <v-app-bar-title class="app-title d-none d-sm-flex">
        <RouterLink :to="{ name: 'home' }" class="app-title-link">{{ t('app.title') }}</RouterLink>
      </v-app-bar-title>
      <v-spacer />
      <!-- the editor toolbar (lg and up) is teleported here -->
      <div id="app-header-center" class="header-center-slot"></div>
      <v-spacer />
      <!-- editor views teleport their actions here -->
      <div id="app-header-actions" class="header-actions-slot"></div>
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
  </v-app>
</template>

<style scoped>
.app-title-link {
  color: inherit;
  text-decoration: none;
}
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
