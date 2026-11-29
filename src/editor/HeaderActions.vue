<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'
import {
  mdiDotsVertical,
  mdiEye,
  mdiEyeOutline,
  mdiFullscreen,
  mdiFullscreenExit,
  mdiLogin,
  mdiLogout,
  mdiPlus,
  mdiViewSplitHorizontal,
} from '@mdi/js'
import { t } from '@/i18n'
import AddElementDialog from './AddElementDialog.vue'
import { useEditorContext } from './useEditor'

/**
 * Editor actions that live in the app bar. The content is teleported into the empty
 * `#app-header-actions` slot of App.vue; the component stays in the editor's provide scope.
 */
const ctx = useEditorContext()
const { smAndDown, xs, lgAndUp, xlAndUp } = useDisplay()

/** `ready`: a panel is loaded; the fullscreen state is owned by the view so it survives panel changes. */
const props = withDefaults(
  defineProps<{
    ready?: boolean
    fullscreenSupported?: boolean
    isFullscreen?: boolean
  }>(),
  { ready: true, fullscreenSupported: false, isFullscreen: false },
)
const emit = defineEmits<{ toggleFullscreen: [] }>()
const adding = ref(false)
const addButton = ref<{ $el: HTMLElement } | null>(null)
// the dialog is attached elsewhere: give the focus back to the button that opened it
watch(adding, async (open) => {
  if (open) return
  await nextTick()
  addButton.value?.$el.focus()
})
// Without the app bar slot (a view mounted on its own) the actions render in place.
const hasTarget = document.querySelector('#app-header-actions') !== null

// icon-only below md, and from lg to xl where the editor toolbar shares the bar with the actions
const compact = computed(() => smAndDown.value || (lgAndUp.value && !xlAndUp.value))
// the base reason (not loaded / read-only) comes from the editor context
const editReason = computed(
  () => ctx.disabledReason.value.base ?? (props.ready ? null : t('editor.reason.notLoaded')),
)

/** The add buttons that sit before the green plus; on xs they move into the overflow menu. */
const adders = computed(() => [
  {
    id: 'add-rail',
    icon: mdiViewSplitHorizontal,
    label: t('editor.header.addRail'),
    title: t('editor.toolbar.addRailTitle'),
    reason: editReason.value ?? ctx.disabledReason.value.rail,
    run: ctx.addRail,
  },
  {
    id: 'add-input-cable',
    icon: mdiLogin,
    label: t('editor.header.addInputCable'),
    title: t('editor.history.addInputCable'),
    reason: editReason.value ?? ctx.disabledReason.value.inputCable,
    run: ctx.addInputCable,
  },
  {
    id: 'add-output-cable',
    icon: mdiLogout,
    label: t('editor.header.addOutputCable'),
    title: t('editor.history.addOutputCable'),
    reason: editReason.value ?? ctx.disabledReason.value.outputCable,
    run: ctx.addOutputCable,
  },
])
const translucentLabel = computed(() => t('editor.header.translucentShort'))
const fullscreenLabel = computed(() =>
  props.isFullscreen ? t('editor.header.exitFullscreen') : t('editor.header.fullscreen'),
)
</script>

<template>
  <Teleport to="#app-header-actions" :disabled="!hasTarget">
    <div class="header-actions" role="group" :aria-label="t('editor.header.ariaLabel')">
      <v-menu v-if="xs">
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            type="button"
            size="small"
            variant="text"
            :icon="mdiDotsVertical"
            :title="t('editor.header.more')"
            :aria-label="t('editor.header.more')"
            data-testid="header-overflow-button"
          />
        </template>
        <v-list density="compact">
          <v-list-item
            v-for="a in adders"
            :key="a.id"
            :prepend-icon="a.icon"
            :title="a.label"
            :disabled="!!a.reason"
            :data-testid="a.id"
            @click="a.run()"
          >
            <template v-if="a.reason" #subtitle>{{ a.reason }}</template>
          </v-list-item>
        </v-list>
      </v-menu>
      <template v-else>
        <v-btn
          v-for="a in adders"
          :key="a.id"
          type="button"
          size="small"
          :icon="compact ? a.icon : undefined"
          :prepend-icon="compact ? undefined : mdiPlus"
          :disabled="!!a.reason"
          :title="a.reason ?? a.title"
          :aria-label="a.label"
          :aria-describedby="a.reason ? `header-reason-${a.id}` : undefined"
          :data-testid="a.id"
          :text="compact ? undefined : a.label"
          @click="a.run()"
        />
        <template v-for="a in adders" :key="`reason-${a.id}`">
          <span v-if="a.reason" :id="`header-reason-${a.id}`" class="sr-only">{{ a.reason }}</span>
        </template>
      </template>
      <v-btn
        ref="addButton"
        type="button"
        size="small"
        color="success"
        aria-haspopup="dialog"
        variant="flat"
        :icon="mdiPlus"
        :disabled="!!editReason"
        :title="editReason ?? t('editor.header.addElement')"
        :aria-label="t('editor.header.addElement')"
        :aria-describedby="editReason ? 'header-reason-add-element' : undefined"
        data-testid="add-element-button"
        @click="adding = true"
      />
      <v-btn
        type="button"
        size="small"
        :icon="ctx.translucent.value ? mdiEye : mdiEyeOutline"
        :variant="ctx.translucent.value ? 'flat' : 'tonal'"
        :color="ctx.translucent.value ? 'primary' : undefined"
        :aria-pressed="ctx.translucent.value"
        :title="t('editor.toolbar.translucentTitle')"
        :aria-label="translucentLabel"
        :disabled="!ready"
        data-testid="translucent-toggle"
        @click="ctx.translucent.value = !ctx.translucent.value"
      />
      <v-btn
        v-if="fullscreenSupported"
        type="button"
        size="small"
        variant="text"
        :icon="props.isFullscreen ? mdiFullscreenExit : mdiFullscreen"
        :title="fullscreenLabel"
        :aria-label="fullscreenLabel"
        data-testid="fullscreen-toggle"
        @click="emit('toggleFullscreen')"
      />
    </div>
    <span v-if="editReason" id="header-reason-add-element" class="sr-only">{{ editReason }}</span>
    <AddElementDialog v-model="adding" />
  </Teleport>
</template>

<style scoped>
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.header-actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
</style>
