<script setup lang="ts">
import { computed } from 'vue'
import { mdiClose } from '@mdi/js'
import { atsDefaultWidth } from '@/domain/ats'
import { ACCESSORY_DEFAULTS, accessoryDefaultWidth, deviceDefaults } from '@/domain/deviceStyles'
import type { AccessoryType, DeviceStyle, Phases } from '@/domain/panelContent'
import { NEW_RAIL_BLOCK, NEW_ROW_BLOCK } from '@/domain/terminalDefaults'
import type { MessageKey } from '@/domain/translate'
import { t } from '@/i18n'
import AddElementThumb, { type ThumbKind } from './AddElementThumb.vue'
import { useEditorContext } from './useEditor'

const open = defineModel<boolean>({ required: true })

const ctx = useEditorContext()

type CardKind =
  | 'breaker'
  | 'rcd'
  | 'rcbo'
  | 'voltage-relay'
  | 'spd'
  | 'switch'
  | 'contactor'
  | 'impulse-relay'
  | 'ats'
  | 'socket'
  | 'lamp'
  | 'block'
  | 'busbar-l'
  | 'busbar-ln'
  | 'busbar-l3'
  | 'busbar-l3n'
  | 'row-block-top'
  | 'row-block-bottom'

type GroupId = 'protection' | 'switching' | 'loads' | 'terminals'

interface Card {
  kind: CardKind
  group: GroupId
  name: string
  title: string
  /** Subtitle: width (and poles / phases when the mode makes them part of the choice); null for a busbar. */
  detail: string | null
  thumb: ThumbKind
  reason: string | null
  add: () => void
}

const reasons = computed(() => ctx.disabledReason.value)
const mode = computed<Phases>(() => ctx.phaseMode.value)

/** A device card: width and poles come from the creation defaults of the current mode. */
function deviceCard(
  kind: CardKind,
  group: GroupId,
  style: DeviceStyle,
  nameKey: 'breaker' | 'rcd' | 'rcbo' | 'voltageRelay' | 'switch' | 'contactor' | 'impulseRelay',
  titleKey: MessageKey,
): Card {
  const defaults = deviceDefaults(style, mode.value)
  return {
    kind,
    group,
    name: t(`editor.addDialog.names.${nameKey}`),
    title: t(titleKey),
    detail:
      mode.value === 3
        ? t('editor.addDialog.widthPoles', {
            poles: defaults.poles.length,
            n: defaults.widthModules,
          })
        : t('editor.addDialog.width', { n: defaults.widthModules }),
    thumb: { kind: 'device', style, phases: mode.value },
    reason: reasons.value[nameKey],
    add: () => ctx.addDevice(style),
  }
}

/** A surge protector or a lamp card (1 or 3 phases by the mode); a socket has no phases. */
function accessoryCard(
  kind: CardKind,
  type: AccessoryType,
  nameKey: 'spd' | 'socket' | 'lamp',
  titleKey: MessageKey,
  group: GroupId,
): Card {
  const phases = type === 'socket' ? ACCESSORY_DEFAULTS.socket.phases : mode.value
  const width = accessoryDefaultWidth(type, phases)
  return {
    kind,
    group,
    name: t(`editor.addDialog.names.${nameKey}`),
    title: t(titleKey),
    detail:
      type !== 'socket' && mode.value === 3
        ? t('editor.addDialog.widthThreePhase', { n: width })
        : t('editor.addDialog.width', { n: width }),
    thumb:
      type === 'socket'
        ? { kind: 'accessory', type }
        : { kind: 'accessory', type, phases: mode.value },
    reason: reasons.value[nameKey],
    add: () => ctx.addAccessory(type),
  }
}

const cards = computed<Card[]>(() => {
  const r = reasons.value
  const three = mode.value === 3
  const atsWidth = atsDefaultWidth(mode.value)
  return [
    deviceCard('breaker', 'protection', 'breaker', 'breaker', 'editor.toolbar.addBreakerTitle'),
    deviceCard('rcd', 'protection', 'rcd', 'rcd', 'editor.toolbar.addRcdTitle'),
    deviceCard('rcbo', 'protection', 'rcbo', 'rcbo', 'editor.toolbar.addRcboTitle'),
    deviceCard(
      'voltage-relay',
      'protection',
      'voltageRelay',
      'voltageRelay',
      'editor.toolbar.addVoltageRelayTitle',
    ),
    accessoryCard('spd', 'spd', 'spd', 'editor.toolbar.addSpdTitle', 'protection'),
    deviceCard('switch', 'switching', 'switch', 'switch', 'editor.toolbar.addSwitchTitle'),
    deviceCard(
      'contactor',
      'switching',
      'contactor',
      'contactor',
      'editor.toolbar.addContactorTitle',
    ),
    deviceCard(
      'impulse-relay',
      'switching',
      'impulseRelay',
      'impulseRelay',
      'editor.toolbar.addImpulseRelayTitle',
    ),
    {
      kind: 'ats',
      group: 'switching',
      name: t('editor.addDialog.names.ats'),
      title: t('editor.toolbar.addAtsTitle'),
      detail: three
        ? t('editor.addDialog.widthThreePhase', { n: atsWidth })
        : t('editor.addDialog.width', { n: atsWidth }),
      thumb: { kind: 'ats', phases: mode.value },
      reason: r.ats,
      add: ctx.addAts,
    },
    accessoryCard('socket', 'socket', 'socket', 'editor.toolbar.addSocketTitle', 'loads'),
    accessoryCard('lamp', 'lamp', 'lamp', 'editor.toolbar.addLampTitle', 'loads'),
    {
      kind: 'block',
      group: 'terminals',
      name: t('editor.addDialog.names.block'),
      title: t('editor.toolbar.addBlockTitle'),
      detail: t('editor.addDialog.width', { n: NEW_RAIL_BLOCK.widthModules }),
      thumb: { kind: 'block' },
      reason: r.block,
      add: ctx.addBlock,
    },
    ...(three
      ? ([
          {
            kind: 'busbar-l3',
            group: 'terminals',
            name: t('editor.addDialog.names.busbarL3'),
            title: t('editor.toolbar.addBusbarL3Title'),
            detail: null,
            thumb: { kind: 'busbar', type: 'L3' },
            reason: r.busbar,
            add: () => ctx.addBusbar('L3'),
          },
          {
            kind: 'busbar-l3n',
            group: 'terminals',
            name: t('editor.addDialog.names.busbarL3N'),
            title: t('editor.toolbar.addBusbarL3NTitle'),
            detail: null,
            thumb: { kind: 'busbar', type: 'L3N' },
            reason: r.busbar,
            add: () => ctx.addBusbar('L3N'),
          },
        ] satisfies Card[])
      : ([
          {
            kind: 'busbar-l',
            group: 'terminals',
            name: t('editor.addDialog.names.busbarL'),
            title: t('editor.toolbar.addBusbarLTitle'),
            detail: null,
            thumb: { kind: 'busbar', type: 'L' },
            reason: r.busbar,
            add: () => ctx.addBusbar('L'),
          },
          {
            kind: 'busbar-ln',
            group: 'terminals',
            name: t('editor.addDialog.names.busbarLN'),
            title: t('editor.toolbar.addBusbarLNTitle'),
            detail: null,
            thumb: { kind: 'busbar', type: 'LN' },
            reason: r.busbar,
            add: () => ctx.addBusbar('LN'),
          },
        ] satisfies Card[])),
    {
      kind: 'row-block-top',
      group: 'terminals',
      name: t('editor.addDialog.names.rowBlockTop'),
      title: t('editor.toolbar.addRowBlockTopTitle'),
      detail: t('editor.addDialog.width', { n: NEW_ROW_BLOCK.widthModules }),
      thumb: { kind: 'rowBlock' },
      reason: r.rowBlock.top,
      add: () => ctx.addRowBlock('top'),
    },
    {
      kind: 'row-block-bottom',
      group: 'terminals',
      name: t('editor.addDialog.names.rowBlockBottom'),
      title: t('editor.toolbar.addRowBlockBottomTitle'),
      detail: t('editor.addDialog.width', { n: NEW_ROW_BLOCK.widthModules }),
      thumb: { kind: 'rowBlock' },
      reason: r.rowBlock.bottom,
      add: () => ctx.addRowBlock('bottom'),
    },
  ]
})

const groupIds: readonly GroupId[] = ['protection', 'switching', 'loads', 'terminals']
const groups = computed(() =>
  groupIds.map((id) => ({
    id,
    title: t(`editor.addDialog.groups.${id}`),
    cards: cards.value.filter((c) => c.group === id),
  })),
)

function choose(card: Card) {
  if (card.reason) return
  card.add()
  open.value = false
}
</script>

<template>
  <!-- attached to the app root: the schematic colours (--schematic-*) are defined there -->
  <v-dialog
    v-model="open"
    max-width="720"
    attach=".v-application"
    aria-labelledby="add-element-title"
  >
    <v-card data-testid="add-element-dialog">
      <v-card-title class="d-flex align-center">
        <span id="add-element-title" class="flex-grow-1">{{ t('editor.addDialog.title') }}</span>
        <v-btn
          type="button"
          variant="text"
          density="comfortable"
          :icon="mdiClose"
          :title="t('editor.addDialog.close')"
          :aria-label="t('editor.addDialog.close')"
          @click="open = false"
        />
      </v-card-title>
      <v-card-text>
        <v-btn-toggle
          :model-value="ctx.phaseMode.value"
          mandatory
          density="comfortable"
          color="primary"
          class="mode-toggle"
          role="group"
          :aria-label="t('editor.addDialog.phaseMode')"
          data-testid="phase-mode-toggle"
          @update:model-value="(v: Phases) => (ctx.phaseMode.value = v)"
        >
          <v-btn
            :value="1"
            size="small"
            :aria-pressed="ctx.phaseMode.value === 1"
            data-testid="phase-mode-1"
          >
            {{ t('editor.addDialog.phase1') }}
          </v-btn>
          <v-btn
            :value="3"
            size="small"
            :aria-pressed="ctx.phaseMode.value === 3"
            data-testid="phase-mode-3"
          >
            {{ t('editor.addDialog.phase3') }}
          </v-btn>
        </v-btn-toggle>
        <section v-for="group in groups" :key="group.id" class="group">
          <h3 class="group-title text-subtitle-2">{{ group.title }}</h3>
          <div class="grid">
            <button
              v-for="card in group.cards"
              :key="card.kind"
              type="button"
              class="card"
              :class="{ disabled: !!card.reason }"
              :aria-disabled="!!card.reason"
              :aria-describedby="card.reason ? `add-element-reason-${card.kind}` : undefined"
              :title="card.reason ?? card.title"
              :data-testid="`add-element-${card.kind}`"
              @click="choose(card)"
            >
              <span class="thumb"><AddElementThumb :thumb="card.thumb" /></span>
              <span class="name">{{ card.name }}</span>
              <span v-if="card.detail !== null" class="width text-medium-emphasis">
                {{ card.detail }}
              </span>
              <span
                v-if="card.reason"
                :id="`add-element-reason-${card.kind}`"
                class="reason text-error"
              >
                {{ card.reason }}
              </span>
            </button>
          </div>
        </section>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.mode-toggle {
  margin-bottom: 1rem;
}
.group + .group {
  margin-top: 1rem;
}
.group-title {
  margin: 0 0 0.5rem;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
  gap: 0.75rem;
}
.card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  padding: 0.5rem;
  border: 1px solid rgb(var(--v-theme-on-surface), 0.2);
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.card:hover:not(.disabled),
.card:focus-visible {
  border-color: rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-primary), 0.08);
}
.card.disabled {
  cursor: not-allowed;
}
.card.disabled .thumb,
.card.disabled .name,
.card.disabled .width {
  opacity: 0.45;
}
.thumb {
  display: block;
  width: 100%;
  height: 6.5rem;
}
.name {
  font-weight: 500;
  text-align: center;
}
.width {
  font-size: 0.8rem;
}
.reason {
  font-size: 0.75rem;
  text-align: center;
}
</style>
