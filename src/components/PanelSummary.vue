<script setup lang="ts">
import { computed } from 'vue'
import type { PanelContent, ShortCircuit } from '@/domain/panelContent'
import { buildSummary } from '@/domain/panelSummary'
import { t } from '@/i18n'

const props = defineProps<{ content: PanelContent; shortCircuits: ShortCircuit[] }>()

/** The same sections the PDF table is built from. */
const sections = computed(() => buildSummary(props.content, props.shortCircuits, t))
</script>

<template>
  <v-card variant="outlined" class="pa-3 my-3">
    <section v-for="section in sections" :key="section.id" :aria-labelledby="`sum-${section.id}`">
      <h2 :id="`sum-${section.id}`">{{ section.heading }}</h2>
      <p v-for="(note, i) in section.notes" :key="i">{{ note }}</p>
      <p v-if="section.items.length === 0 && section.empty">{{ section.empty }}</p>
      <v-alert v-if="section.alert" type="error" variant="tonal" density="compact" class="mb-2">
        {{ section.alert }}
      </v-alert>
      <ul v-if="section.items.length > 0">
        <li v-for="item in section.items" :key="item.key">
          {{ item.text }}
          <template v-for="(group, g) in item.groups" :key="g">
            <h3 v-if="group.heading">{{ group.heading }}</h3>
            <p v-if="group.items.length === 0 && group.empty">{{ group.empty }}</p>
            <ul v-else>
              <li v-for="sub in group.items" :key="sub.key">{{ sub.text }}</li>
            </ul>
          </template>
        </li>
      </ul>
    </section>
  </v-card>
</template>
