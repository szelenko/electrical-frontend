<script setup lang="ts">
import { mdiCheck } from '@mdi/js'
import { useAppTheme } from '@/composables/useAppTheme'
import { ACCENTS } from '@/plugins/vuetify'
import { t } from '@/i18n'
import { THEME_MODES, THEME_PALETTES } from '@/theme'

/** The theme mode toggle and the palette swatches (the body of the Settings > Appearance submenu). */
const { mode, palette, isDark, setMode, setPalette } = useAppTheme()
</script>

<template>
  <v-card min-width="260">
    <v-card-text>
      <div class="text-subtitle-2 mb-2" id="appearance-mode-label">
        {{ t('appearance.mode') }}
      </div>
      <v-btn-toggle
        :model-value="mode"
        mandatory
        density="comfortable"
        variant="outlined"
        divided
        role="group"
        aria-labelledby="appearance-mode-label"
        @update:model-value="setMode"
      >
        <v-btn
          v-for="m in THEME_MODES"
          :key="m"
          :value="m"
          :aria-pressed="m === mode"
          :data-testid="`mode-${m}`"
        >
          {{ t(`appearance.modes.${m}`) }}
        </v-btn>
      </v-btn-toggle>
      <div id="appearance-palette-label" class="text-subtitle-2 mt-4 mb-2">
        {{ t('appearance.palette') }}
      </div>
      <div class="swatches" role="group" aria-labelledby="appearance-palette-label">
        <v-btn
          v-for="p in THEME_PALETTES"
          :key="p"
          icon
          :color="ACCENTS[p][isDark ? 'dark' : 'light']"
          :aria-label="t(`appearance.palettes.${p}`)"
          :aria-pressed="p === palette"
          :data-testid="`palette-${p}`"
          :title="t(`appearance.palettes.${p}`)"
          size="small"
          variant="flat"
          @click="setPalette(p)"
        >
          <v-icon v-if="p === palette" :icon="mdiCheck" />
        </v-btn>
      </div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.swatches {
  display: flex;
  gap: 0.75rem;
}
</style>
