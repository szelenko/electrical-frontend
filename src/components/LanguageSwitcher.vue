<script setup lang="ts">
import { computed, watch } from 'vue'
import { localeNotSaved } from '@/composables/localeNotice'
import { useLocale } from '@/composables/useLocale'
import { isLocale, t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const { locale, locales, setLocale } = useLocale()
const auth = useAuthStore()
// a notice from a signed-in session must not outlive it
watch(
  () => auth.status,
  (status) => {
    if (status !== 'authenticated') localeNotSaved.value = false
  },
)
const items = computed(() => locales.map((l) => ({ title: t(`common.languages.${l}`), value: l })))

async function onChange(value: unknown) {
  if (!isLocale(value)) return
  const saved = await setLocale(value)
  // null: a newer choice replaced this one, its result decides
  if (saved !== null) localeNotSaved.value = !saved
}
</script>

<template>
  <v-select
    :model-value="locale"
    :items="items"
    :label="t('common.language')"
    :disabled="auth.status === 'unknown'"
    class="locale-select"
    data-testid="language-switcher"
    @update:model-value="onChange"
  />
</template>

<style scoped>
.locale-select {
  flex: 0 0 10.5rem;
}
@media (max-width: 1399px) {
  /* the editor toolbar sits in the app bar from lg: make room for the help button */
  .locale-select {
    flex-basis: 9rem;
  }
}
</style>
