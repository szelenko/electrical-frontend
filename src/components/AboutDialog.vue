<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { REPO_BACKEND, REPO_FRONTEND } from '@/appLinks'
import { fetchApiVersion } from '@/api/version'
import { i18n, t } from '@/i18n'

const open = defineModel<boolean>({ required: true })

const apiVersion = ref<string | null>(null)
// reactive to the UI language (`i18n.global.locale` is a ref)
const buildDate = computed(() =>
  new Intl.DateTimeFormat(i18n.global.locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(__APP_BUILD_DATE__)),
)
const appText = computed(() =>
  __APP_COMMIT__
    ? t('about.version', { version: __APP_VERSION__, commit: __APP_COMMIT__ })
    : t('about.versionNoCommit', { version: __APP_VERSION__ }),
)

// the API version is read each time the dialog opens; it is optional and omitted silently on failure
let request = 0
watch(open, async (isOpen) => {
  if (!isOpen) return
  const mine = ++request
  apiVersion.value = null
  try {
    const { version } = await fetchApiVersion()
    if (mine === request) apiVersion.value = version ?? null
  } catch {
    // omitted
  }
})
</script>

<template>
  <v-dialog v-model="open" max-width="30rem">
    <v-card data-testid="about-dialog" :title="t('about.title')">
      <v-card-text>
        <p class="text-h6">{{ t('app.title') }}</p>
        <p data-testid="app-version">{{ appText }}</p>
        <p v-if="apiVersion" data-testid="api-version">
          {{ t('about.api', { version: apiVersion }) }}
        </p>
        <p class="text-medium-emphasis" data-testid="build-date">
          {{ t('about.buildDate', { date: buildDate }) }}
        </p>
        <p class="mt-3">
          {{ t('about.license') }}
          <a
            href="https://polyformproject.org/licenses/noncommercial/1.0.0/"
            target="_blank"
            rel="noopener noreferrer"
            >{{ t('about.licenseName') }}</a
          >
        </p>
        <ul class="mt-3 about-links">
          <li>
            <a :href="REPO_FRONTEND" target="_blank" rel="noopener noreferrer">{{
              t('about.frontendRepo')
            }}</a>
          </li>
          <li>
            <a :href="REPO_BACKEND" target="_blank" rel="noopener noreferrer">{{
              t('about.backendRepo')
            }}</a>
          </li>
        </ul>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn type="button" @click="open = false">{{ t('common.close') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.about-links {
  padding-inline-start: 1.25rem;
}
</style>
