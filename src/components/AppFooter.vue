<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchApiVersion } from '@/api/version'
import { i18n, t } from '@/i18n'

// reactive to the UI language (`i18n.global.locale` is a ref)
const buildDate = computed(() =>
  new Intl.DateTimeFormat(i18n.global.locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(__APP_BUILD_DATE__)),
)
const apiVersion = ref<string | null>(null)

const appText = computed(() =>
  __APP_COMMIT__
    ? t('footer.version', { version: __APP_VERSION__, commit: __APP_COMMIT__ })
    : t('footer.versionNoCommit', { version: __APP_VERSION__ }),
)

onMounted(async () => {
  try {
    apiVersion.value = (await fetchApiVersion()).version ?? null
  } catch {
    // the API part is optional: omitted silently
  }
})
</script>

<template>
  <v-footer app height="24" border="t" class="app-footer text-caption text-medium-emphasis">
    <span data-testid="app-version" :title="buildDate">{{ appText }}</span>
    <template v-if="apiVersion">
      <span aria-hidden="true">&nbsp;·&nbsp;</span>
      <span data-testid="api-version">{{ t('footer.api', { version: apiVersion }) }}</span>
    </template>
  </v-footer>
</template>

<style scoped>
.app-footer {
  justify-content: center;
  padding-block: 0;
  user-select: text;
}
</style>
