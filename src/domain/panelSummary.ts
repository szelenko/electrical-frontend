/**
 * The content table («Таблиця вмісту») of a panel as plain text, built once for the on-screen
 * summary (`PanelSummary.vue`) and the PDF table (`pdfExport.ts`). Text comes through the `t`
 * parameter; nothing here imports Vue or vue-i18n.
 */
import {
  colourName,
  describeElement,
  describePanelWire,
  describeShortCircuit,
  formatInputCableLabel,
  rowBlocks,
  type InputCable,
  type OutputCable,
  type PanelContent,
  type RowId,
  type ShortCircuit,
  type TerminalBlock,
  type WireColour,
} from './panelContent'
import { busbarTypeName } from './busbars'
import type { Translate } from './translate'

export interface SummaryItem {
  key: string
  text: string
  /** Nested lists under the item (a cable's wires, a rail's devices / busbars / blocks). */
  groups: SummaryGroup[]
}

export interface SummaryGroup {
  heading: string | null
  items: SummaryItem[]
  /** Shown instead of the (empty) list. */
  empty: string | null
}

export interface SummarySection {
  id: string
  heading: string
  /** Paragraphs before the list. */
  notes: string[]
  items: SummaryItem[]
  /** Shown instead of the (empty) list. */
  empty: string | null
  /** A highlighted line above the list (found short circuits). */
  alert: string | null
}

const ROWS: readonly RowId[] = ['top', 'bottom']

const leaf = (key: string, text: string): SummaryItem => ({ key, text, groups: [] })

export function buildSummary(
  content: PanelContent,
  shortCircuits: readonly ShortCircuit[],
  t: Translate,
): SummarySection[] {
  const colourOrGrey = (colour: WireColour | null) =>
    colour ? colourName(colour, t) : t('domain.colour.default')
  const cableTitle = (n: number, label: string) =>
    label ? t('panels.summary.cableLabelled', { n, label }) : t('panels.summary.cable', { n })
  const placement = (side: PanelContent['inputCableSide']) =>
    t('panels.summary.placement', { side: t(`domain.cableSide.${side}`) })
  const cableWires = (cable: InputCable | OutputCable): SummaryGroup => ({
    heading: null,
    empty: null,
    items: cable.wires.map((wire, j) =>
      leaf(wire.id, t('panels.summary.wire', { n: j + 1, colour: colourName(wire.colour, t) })),
    ),
  })
  const none = t('common.none')

  const input: SummarySection = {
    id: 'input',
    heading: t('panels.summary.inputCables'),
    notes: [placement(content.inputCableSide)],
    empty: null,
    alert: null,
    items: content.inputCables.map((cable, i) => ({
      key: cable.id,
      text: `${cableTitle(i + 1, cable.label)}: ${formatInputCableLabel(cable, t)}`,
      groups: [cableWires(cable)],
    })),
  }
  const output: SummarySection = {
    id: 'output',
    heading: t('panels.summary.outputCables'),
    notes: [placement(content.outputCableSide)],
    empty: none,
    alert: null,
    items: content.outputCables.map((cable, i) => ({
      key: cable.id,
      text: `${cableTitle(i + 1, cable.label)}: ${cable.description}`,
      groups: [cableWires(cable)],
    })),
  }
  const rows = ROWS.map((row): SummarySection => ({
    id: `row-${row}`,
    heading: t(`domain.rowTitle.${row}`),
    notes: [],
    empty: none,
    alert: null,
    items: rowBlocks(content, row).map((block) =>
      leaf(
        block.id,
        t('panels.summary.rowBlock', {
          name: block.label || t('panels.summary.defaultBlock'),
          width: block.widthModules,
          count: block.terminalCount,
          colour: colourOrGrey(block.colour),
        }),
      ),
    ),
  }))

  const railBlock = (block: TerminalBlock) => {
    const params = {
      width: block.widthModules,
      count: block.terminalCount,
      colour: colourOrGrey(block.colour),
    }
    return leaf(
      block.id,
      block.label
        ? t('panels.summary.railBlockLabelled', { label: block.label, ...params })
        : t('panels.summary.railBlock', params),
    )
  }
  const rails: SummarySection = {
    id: 'rails',
    heading: t('panels.summary.rails'),
    notes: [t('panels.summary.railWidth', { n: content.railWidthModules })],
    empty: none,
    alert: null,
    items: content.rails.map((rail, i) => {
      const groups: SummaryGroup[] = [
        {
          heading: t('panels.summary.devices'),
          empty: none,
          items: rail.elements.map((element) => leaf(element.id, describeElement(element, t))),
        },
      ]
      if (rail.busbars.length > 0) {
        groups.push({
          heading: t('panels.summary.busbars'),
          empty: null,
          items: rail.busbars.map((busbar) =>
            leaf(
              busbar.id,
              t('panels.summary.busbar', {
                type: busbarTypeName(busbar.type),
                n: busbar.count,
                colour: colourOrGrey(busbar.colour),
              }),
            ),
          ),
        })
      }
      groups.push({
        heading: t('panels.summary.terminalBlocks'),
        empty: none,
        items: rail.terminalBlocks.map(railBlock),
      })
      return {
        key: rail.id,
        text: t('panels.summary.rail', { n: i + 1, spacing: rail.spacingMm }),
        groups,
      }
    }),
  }
  const wires: SummarySection = {
    id: 'wires',
    heading: t('panels.summary.wires'),
    notes: [t('panels.summary.wireCount', { n: content.wires.length })],
    empty: null,
    alert: null,
    items: content.wires.map((wire, i) => leaf(wire.id, describePanelWire(content, wire, i, t))),
  }
  const circuits = shortCircuits.map((group) => describeShortCircuit(content, group, t))
  const short: SummarySection = {
    id: 'sc',
    heading: t('panels.summary.shortCircuits'),
    notes: [],
    empty: t('panels.summary.noShortCircuits'),
    alert:
      circuits.length > 0 ? t('panels.summary.foundShortCircuits', { n: circuits.length }) : null,
    items: circuits.map((group, i) =>
      leaf(
        String(i),
        t('panels.summary.group', {
          n: i + 1,
          sources: group.sources.join('; '),
          wires: group.wires.join(', ') || t('panels.summary.noWires'),
        }),
      ),
    ),
  }
  return [input, output, ...rows, rails, wires, short]
}
