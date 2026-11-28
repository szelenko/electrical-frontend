import { describe, expect, it } from 'vitest'
import {
  addAuto,
  ats,
  block,
  busbar,
  buildWorld,
  content,
  cw,
  element,
  id,
  inputCable,
  outputCable,
  rail,
  rowBlock,
  run,
  pole,
} from '@/domain/__tests__/helpers'
import { buildSummary } from '@/domain/panelSummary'
import { buildPdfTable } from '@/domain/pdfExport'
import type { PanelContent } from '@/domain/panelContent'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { t } from '@/i18n'
import { mountPlugins } from '@/test/mountWithPlugins'
import PanelSummary from '../PanelSummary.vue'

/** A panel with every kind of summary line: labels, row blocks, busbar, ATS, short circuit. */
function richPanel(): PanelContent {
  let c = content({
    inputCables: [inputCable(1, [2, 3], ['brown', 'blue']), inputCable(4, [5], ['green-yellow'])],
    outputCables: [
      { ...outputCable(6, [7]), description: 'Розетки кухні', label: 'К1' },
      { ...outputCable(8, [9]), load: 'lighting' },
    ],
    terminalRow: [{ ...rowBlock(50, 0, 4), label: 'PE', colour: 'green-yellow' }],
    bottomTerminalRow: [rowBlock(51, 2, 3)],
    rails: [
      rail(
        10,
        24,
        150,
        [
          element(20, 0, 2, 2, { label: 'Ввід', marking: 'QF1' }),
          element(21, 2, 2, 2),
          ats(22, 4, 3),
        ],
        [block(40, 8, 1, 4), { ...block(41, 9, 1, 2), label: 'N', colour: 'blue' }],
        [busbar(60, 'LN', id(20), 2)],
      ),
      rail(11, 24, 100, [], []),
    ],
  })
  c = run(c, addAuto(30, cw(id(2)), pole(id(20), 0, 'input'))).content
  c = run(c, addAuto(31, cw(id(3)), cw(id(2)))).content
  return c
}

/** Every non-empty text node of the rendered summary, in document order. */
function renderedTexts(c: PanelContent): string[] {
  const wrapper = mountPlugins(PanelSummary, {
    props: { content: c, shortCircuits: checkShortCircuits(c) },
  })
  const walker = document.createTreeWalker(wrapper.element, NodeFilter.SHOW_TEXT)
  const out: string[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (text) out.push(text)
  }
  return out
}

/** The same strings from the PDF table (the «– » sub-item mark is PDF-only; the DOM trims blanks). */
function tableTexts(c: PanelContent): string[] {
  const table = buildPdfTable(
    t('panels.view.showTable'),
    buildSummary(c, checkShortCircuits(c), t),
    t,
  )
  return table.sections.flatMap((s) => [
    s.heading,
    ...s.rows.flat().map((cell) => cell.replace(/^– /, '').trim()),
  ])
}

describe('PDF table vs the on-screen summary', () => {
  it.each([
    ['a world with wires', buildWorld()],
    ['every kind of line', richPanel()],
    ['an empty panel', content()],
  ])('lists the same texts in the same order: %s', (_name, c) => {
    const rendered = renderedTexts(c)
    expect(rendered.length).toBeGreaterThan(5)
    expect(tableTexts(c)).toEqual(rendered)
  })

  it('has the same section headings as the screen', () => {
    const c = richPanel()
    const sections = buildSummary(c, checkShortCircuits(c), t)
    const wrapper = mountPlugins(PanelSummary, {
      props: { content: c, shortCircuits: checkShortCircuits(c) },
    })
    const headings = wrapper.findAll('h2').map((h) => h.text())
    expect(headings).toEqual(sections.map((s) => s.heading))
    expect(buildPdfTable('T', sections, t).sections.map((s) => s.heading)).toEqual(headings)
  })

  it('reports the found short circuits in both', () => {
    const c = richPanel()
    expect(checkShortCircuits(c).length).toBeGreaterThan(0)
    const alert = t('panels.summary.foundShortCircuits', { n: checkShortCircuits(c).length })
    expect(renderedTexts(c)).toContain(alert)
    expect(tableTexts(c)).toContain(alert)
  })

  it('reports no short circuit in both when there is none', () => {
    const c = buildWorld()
    expect(renderedTexts(c)).toContain(t('panels.summary.noShortCircuits'))
    expect(tableTexts(c)).toContain(t('panels.summary.noShortCircuits'))
  })

  it('follows the locale (English text in the table when the locale is en)', async () => {
    const { applyLocale } = await import('@/i18n')
    applyLocale('en')
    try {
      const c = buildWorld()
      const en = tableTexts(c)
      expect(en).toContain(t('panels.summary.inputCables'))
      expect(en).not.toContain('Вхідні кабелі')
      expect(en).toEqual(renderedTexts(c))
    } finally {
      applyLocale('uk')
    }
  })
})
