import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '@/i18n'
import {
  MIN_A4_SCALE,
  PDF_LIMITS,
  PDF_PAGE_MARGINS_MM,
  buildPdfTable,
  clip,
  formatScale,
  pdfFileName,
  printScale,
  suggestPaper,
  type PdfTable,
} from '../pdfExport'
import type { SummaryItem, SummarySection } from '../panelSummary'

const NOTICE = t('editor.export.tableTruncated')
const chars = (s: string) => [...s].length
const last = <T>(list: readonly T[], fromEnd = 1): T | undefined => list[list.length - fromEnd]

const item = (text: string, groups: SummaryItem['groups'] = []): SummaryItem => ({
  key: text,
  text,
  groups,
})
const section = (n: number, over: Partial<SummarySection> = {}): SummarySection => ({
  id: `s${n}`,
  heading: `Section ${n}`,
  notes: [],
  items: [],
  empty: null,
  alert: null,
  ...over,
})
const rowsOf = (table: PdfTable) => table.sections.flatMap((s) => s.rows)
const totalChars = (table: PdfTable) =>
  chars(table.title) +
  table.sections.reduce(
    (sum, s) => sum + chars(s.heading) + s.rows.flat().reduce((n, c) => n + chars(c), 0),
    0,
  )

/** The limits the backend enforces on the request table (panel-domain, "PDF export"). */
function expectWithinLimits(table: PdfTable) {
  expect(table.sections.length).toBeLessThanOrEqual(PDF_LIMITS.sections)
  expect(rowsOf(table).length).toBeLessThanOrEqual(PDF_LIMITS.rows)
  for (const row of rowsOf(table)) {
    expect(row.length).toBeLessThanOrEqual(PDF_LIMITS.cells)
    for (const cell of row) expect(chars(cell)).toBeLessThanOrEqual(PDF_LIMITS.cellChars)
  }
  expect(totalChars(table)).toBeLessThanOrEqual(PDF_LIMITS.tableChars)
}

describe('PDF_LIMITS (the backend contract)', () => {
  it('has the documented values', () => {
    expect(PDF_LIMITS).toEqual({
      bodyBytes: 6 * 1024 * 1024,
      svgBytes: 5 * 1024 * 1024,
      sections: 50,
      rows: 2000,
      cells: 10,
      cellChars: 500,
      tableChars: 200_000,
    })
  })
})

describe('buildPdfTable: structure', () => {
  it('keeps the title and the section headings', () => {
    const table = buildPdfTable('Title', [section(1), section(2)], t)
    expect(table.title).toBe('Title')
    expect(table.sections.map((s) => s.heading)).toEqual(['Section 1', 'Section 2'])
  })

  it('emits notes, then the alert, then the items; an item is one row', () => {
    const table = buildPdfTable(
      'T',
      [section(1, { notes: ['n1', 'n2'], alert: 'ALERT', items: [item('a'), item('b')] })],
      t,
    )
    expect(table.sections[0]!.rows).toEqual([['n1'], ['n2'], ['ALERT'], ['a'], ['b']])
  })

  it('puts the empty text in place of an empty list, and not next to items', () => {
    expect(buildPdfTable('T', [section(1, { empty: 'none' })], t).sections[0]!.rows).toEqual([
      ['none'],
    ])
    expect(buildPdfTable('T', [section(1)], t).sections[0]!.rows).toEqual([])
    expect(
      buildPdfTable('T', [section(1, { empty: 'none', items: [item('a')] })], t).sections[0]!.rows,
    ).toEqual([['a']])
  })

  it('puts a headingless sub-list into the cells of the item row', () => {
    const wires = { heading: null, empty: null, items: [item('w1'), item('w2')] }
    const table = buildPdfTable('T', [section(1, { items: [item('Cable', [wires])] })], t)
    expect(table.sections[0]!.rows).toEqual([['Cable', 'w1', 'w2']])
  })

  it('splits an item with more than 10 cells into rows of at most 10', () => {
    const wires = {
      heading: null,
      empty: null,
      items: Array.from({ length: 24 }, (_, i) => item(`w${i}`)),
    }
    const rows = buildPdfTable('T', [section(1, { items: [item('Cable', [wires])] })], t)
      .sections[0]!.rows
    expect(rows.map((r) => r.length)).toEqual([10, 10, 5])
    expect(rows.flat()).toEqual(['Cable', ...Array.from({ length: 24 }, (_, i) => `w${i}`)])
  })

  it('writes a headed sub-list as a heading row and "– " rows, and the empty text when none', () => {
    const devices = { heading: 'Devices', empty: 'none', items: [item('QF1'), item('QF2')] }
    const blocks = { heading: 'Blocks', empty: 'none', items: [] }
    const table = buildPdfTable(
      'T',
      [section(1, { items: [item('Rail 1', [devices, blocks])] })],
      t,
    )
    expect(table.sections[0]!.rows).toEqual([
      ['Rail 1'],
      ['Devices'],
      ['– QF1'],
      ['– QF2'],
      ['Blocks'],
      ['– none'],
    ])
  })

  it('writes a headed sub-list without items and without empty text as the heading only', () => {
    const group = { heading: 'Blocks', empty: null, items: [] }
    const table = buildPdfTable('T', [section(1, { items: [item('Rail', [group])] })], t)
    expect(table.sections[0]!.rows).toEqual([['Rail'], ['Blocks']])
  })

  it('has no truncation row when everything fits', () => {
    const table = buildPdfTable('T', [section(1, { items: [item('a')] })], t)
    expect(rowsOf(table).flat()).not.toContain(NOTICE)
  })

  it('is empty-safe: no sections, no rows', () => {
    expect(buildPdfTable('T', [], t)).toEqual({ title: 'T', sections: [] })
  })
})

describe('buildPdfTable: limits', () => {
  it('cuts a cell above 500 characters with an ellipsis, keeping exactly 500', () => {
    const table = buildPdfTable('T', [section(1, { items: [item('x'.repeat(501))] })], t)
    const cell = table.sections[0]!.rows[0]![0]!
    expect(chars(cell)).toBe(PDF_LIMITS.cellChars)
    expect(cell.endsWith('…')).toBe(true)
  })

  it('keeps a cell of exactly 500 characters untouched', () => {
    const text = 'y'.repeat(PDF_LIMITS.cellChars)
    const table = buildPdfTable('T', [section(1, { items: [item(text)] })], t)
    expect(table.sections[0]!.rows[0]![0]).toBe(text)
  })

  it('counts code points, not UTF-16 units, when cutting a cell', () => {
    const emoji = '😀'.repeat(PDF_LIMITS.cellChars)
    const keep = buildPdfTable('T', [section(1, { items: [item(emoji)] })], t)
    expect(keep.sections[0]!.rows[0]![0]).toBe(emoji)
    const cut = buildPdfTable('T', [section(1, { items: [item(`${emoji}😀`)] })], t)
    const cell = cut.sections[0]!.rows[0]![0]!
    expect(chars(cell)).toBe(PDF_LIMITS.cellChars)
    expect(cell).toBe(`${'😀'.repeat(PDF_LIMITS.cellChars - 1)}…`)
  })

  it('clip(): short text unchanged, long text cut to max with an ellipsis', () => {
    expect(clip('abc', 3)).toBe('abc')
    expect(clip('abcd', 3)).toBe('ab…')
    expect(clip('', 3)).toBe('')
  })

  it('keeps 1999 rows plus a truncation row when there are more than 2000 rows', () => {
    const items = Array.from({ length: PDF_LIMITS.rows + 500 }, (_, i) => item(`row ${i}`))
    const table = buildPdfTable('T', [section(1, { items })], t)
    const rows = rowsOf(table)
    expect(rows).toHaveLength(PDF_LIMITS.rows)
    expect(last(rows)).toEqual([NOTICE])
    expect(last(rows, 2)).toEqual([`row ${PDF_LIMITS.rows - 2}`])
    expectWithinLimits(table)
  })

  it('does not truncate exactly 1999 rows (the room left for the notice)', () => {
    const items = Array.from({ length: PDF_LIMITS.rows - 1 }, (_, i) => item(`row ${i}`))
    const table = buildPdfTable('T', [section(1, { items })], t)
    expect(rowsOf(table)).toHaveLength(PDF_LIMITS.rows - 1)
    expect(rowsOf(table).flat()).not.toContain(NOTICE)
  })

  it('stops at the row limit across sections, drops later sections and puts the notice last', () => {
    const big = (n: number) =>
      section(n, { items: Array.from({ length: 1500 }, (_, i) => item(`s${n} r${i}`)) })
    const table = buildPdfTable('T', [big(1), big(2), big(3)], t)
    expect(table.sections.map((s) => s.heading)).toEqual(['Section 1', 'Section 2'])
    expect(rowsOf(table)).toHaveLength(PDF_LIMITS.rows)
    expect(last(table.sections[1]!.rows)).toEqual([NOTICE])
    expectWithinLimits(table)
  })

  it('stops at the total character limit and ends with the truncation row', () => {
    // 10 cells x 500 chars = 5000 chars per row; 100 rows would be 500 000 chars
    const full = 'z'.repeat(PDF_LIMITS.cellChars)
    const wires = {
      heading: null,
      empty: null,
      items: Array.from({ length: 9 }, () => item(full)),
    }
    const items = Array.from({ length: 100 }, () => item(full, [wires]))
    const table = buildPdfTable('T', [section(1, { items })], t)
    expect(last(rowsOf(table))).toEqual([NOTICE])
    expect(rowsOf(table).length).toBeLessThan(100)
    expect(rowsOf(table).length).toBeGreaterThan(30)
    expectWithinLimits(table)
  })

  it('counts the title and the headings in the total', () => {
    const full = 'z'.repeat(PDF_LIMITS.cellChars)
    const items = Array.from({ length: 450 }, () => item(full))
    const title = 'T'.repeat(5000)
    const table = buildPdfTable(title, [section(1, { items })], t)
    expect(last(rowsOf(table))).toEqual([NOTICE])
    expectWithinLimits(table)
  })

  it('keeps at most 50 sections and marks the cut with the truncation row', () => {
    const sections = Array.from({ length: 60 }, (_, i) => section(i, { items: [item('a')] }))
    const table = buildPdfTable('T', sections, t)
    expect(table.sections).toHaveLength(PDF_LIMITS.sections)
    expect(last(last(table.sections)!.rows)).toEqual([NOTICE])
    expectWithinLimits(table)
  })

  it('does not mark exactly 50 sections', () => {
    const sections = Array.from({ length: 50 }, (_, i) => section(i, { items: [item('a')] }))
    const table = buildPdfTable('T', sections, t)
    expect(table.sections).toHaveLength(50)
    expect(rowsOf(table).flat()).not.toContain(NOTICE)
  })

  it('limits a worst-case table (everything over the limit at once) to the contract', () => {
    const long = 'q'.repeat(2000)
    const wires = {
      heading: null,
      empty: null,
      items: Array.from({ length: 30 }, () => item(long)),
    }
    const sections = Array.from({ length: 80 }, (_, i) =>
      section(i, { notes: [long], items: Array.from({ length: 100 }, () => item(long, [wires])) }),
    )
    const table = buildPdfTable('T'.repeat(300), sections, t)
    expectWithinLimits(table)
    expect(rowsOf(table).flat()).toContain(NOTICE)
  })
})

describe('printScale and suggestPaper', () => {
  const { side, top, bottom } = PDF_PAGE_MARGINS_MM

  it('uses the backend margins 10 / 10 / 18 mm', () => {
    expect(PDF_PAGE_MARGINS_MM).toEqual({ side: 10, top: 10, bottom: 18 })
  })

  it.each([
    // paper, orientation, printable width, printable height
    ['A4', 'portrait', 210 - 2 * side, 297 - top - bottom],
    ['A4', 'landscape', 297 - 2 * side, 210 - top - bottom],
    ['A3', 'portrait', 297 - 2 * side, 420 - top - bottom],
    ['A3', 'landscape', 420 - 2 * side, 297 - top - bottom],
  ] as const)('%s %s: a drawing of the printable size prints at 1:1', (paper, o, w, h) => {
    expect(printScale({ w, h }, paper, o)).toBeCloseTo(1, 10)
    expect(printScale({ w: w * 2, h: h * 2 }, paper, o)).toBeCloseTo(0.5, 10)
  })

  it('is limited by the tighter of width and height', () => {
    // A4 landscape printable area is 277 x 182
    expect(printScale({ w: 554, h: 100 }, 'A4', 'landscape')).toBeCloseTo(0.5, 10)
    expect(printScale({ w: 100, h: 364 }, 'A4', 'landscape')).toBeCloseTo(0.5, 10)
  })

  it('enlarges a small drawing (scale above 1)', () => {
    expect(printScale({ w: 138.5, h: 91 }, 'A4', 'landscape')).toBeCloseTo(2, 10)
  })

  it('suggests A4 for a drawing at exactly 1:4 on A4 and A3 just below it (landscape)', () => {
    // 277 / 1108 = 0.25 exactly
    expect(suggestPaper({ w: 1108, h: 100 })).toEqual({ paper: 'A4', orientation: 'landscape' })
    expect(suggestPaper({ w: 1108.5, h: 100 })).toEqual({ paper: 'A3', orientation: 'landscape' })
    expect(printScale({ w: 1108, h: 100 }, 'A4', 'landscape')).toBeCloseTo(MIN_A4_SCALE, 10)
  })

  it('suggests A3 when the height is the limit (landscape: printable height 182 mm)', () => {
    expect(suggestPaper({ w: 800, h: 728 })).toEqual({ paper: 'A4', orientation: 'landscape' })
    expect(suggestPaper({ w: 800, h: 729 })).toEqual({ paper: 'A3', orientation: 'landscape' })
  })

  it('picks portrait for a tall drawing and judges it against the portrait area', () => {
    // portrait A4 printable area is 190 x 269: 1/4 is h = 1076
    expect(suggestPaper({ w: 100, h: 1076 })).toEqual({ paper: 'A4', orientation: 'portrait' })
    expect(suggestPaper({ w: 100, h: 1077 })).toEqual({ paper: 'A3', orientation: 'portrait' })
    expect(suggestPaper({ w: 761, h: 760 })).toEqual({ paper: 'A3', orientation: 'landscape' })
  })

  it('picks landscape for a square drawing', () => {
    expect(suggestPaper({ w: 100, h: 100 }).orientation).toBe('landscape')
  })

  it('keeps A4 for a small drawing', () => {
    expect(suggestPaper({ w: 300, h: 200 })).toEqual({ paper: 'A4', orientation: 'landscape' })
  })

  it('A3 prints a drawing at twice the A4 scale limit the dialog suggests it for', () => {
    const drawing = { w: 1200, h: 500 }
    expect(suggestPaper(drawing).paper).toBe('A3')
    expect(printScale(drawing, 'A3', 'landscape')).toBeGreaterThanOrEqual(MIN_A4_SCALE)
  })
})

describe('formatScale', () => {
  it.each([
    [1, '1:1'],
    [0.5, '1:2'],
    [0.25, '1:4'],
    [0.2, '1:5'],
    [0.3, '1:3'],
    [0.37, '1:3'],
    [2, '2:1'],
    [1.25, '1.3:1'],
    [1.04, '1:1'],
  ])('%s -> %s', (scale, text) => {
    expect(formatScale(scale)).toBe(text)
  })
})

describe('pdfFileName', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('names the file <name>_<dd-mm-yyyy_HH-ii>.pdf in local time', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 23, 54))
    expect(pdfFileName('щит 1', new Date())).toBe('щит 1_28-11-2026_23-54.pdf')
  })

  it('zero-pads day, month, hour and minute', () => {
    vi.setSystemTime(new Date(2026, 0, 5, 7, 4))
    expect(pdfFileName('A', new Date())).toBe('A_05-01-2026_07-04.pdf')
  })

  it('strips slashes, quotes and control characters from a hostile name', () => {
    vi.setSystemTime(new Date(2026, 0, 5, 7, 4))
    expect(pdfFileName('a/b\\c"d\u0000e\nf\u007f', new Date())).toBe('abcdef_05-01-2026_07-04.pdf')
  })
})
