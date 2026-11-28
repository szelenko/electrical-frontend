/**
 * PDF export, SPA side (see `panel-domain`, "PDF export"): the request shape, the table limits the
 * backend enforces, the flat table built from the content summary, and the paper suggestion.
 */
import type { SummaryItem, SummaryGroup, SummarySection } from './panelSummary'
import type { Translate } from './translate'

export const PDF_PAPERS = ['A4', 'A3'] as const
export type PdfPaper = (typeof PDF_PAPERS)[number]
export const PDF_ORIENTATIONS = ['portrait', 'landscape'] as const
export type PdfOrientation = (typeof PDF_ORIENTATIONS)[number]

/** `table` of the request: plain text, the backend only escapes it. */
export interface PdfTable {
  title: string
  sections: { heading: string; rows: string[][] }[]
}

export const PDF_LIMITS = {
  /** The whole request body (the ingress, nginx and Symfony cap it alike). */
  bodyBytes: 6 * 1024 * 1024,
  svgBytes: 5 * 1024 * 1024,
  sections: 50,
  rows: 2000,
  cells: 10,
  cellChars: 500,
  tableChars: 200_000,
} as const

const chars = (s: string) => [...s].length

/** At most `max` characters (code points), with «…» when cut. */
export function clip(s: string, max: number): string {
  const list = [...s]
  return list.length <= max ? s : `${list.slice(0, max - 1).join('')}…`
}

/** Rows of one item: its text with the headingless sub-list in the same row, headed groups below. */
function itemRows(item: SummaryItem): string[][] {
  const inline: SummaryGroup[] = item.groups.filter((g) => g.heading === null)
  const headed = item.groups.filter((g) => g.heading !== null)
  const cells = [item.text, ...inline.flatMap((g) => g.items.map((i) => i.text))]
  const rows: string[][] = []
  for (let i = 0; i < cells.length; i += PDF_LIMITS.cells) {
    rows.push(cells.slice(i, i + PDF_LIMITS.cells))
  }
  for (const group of headed) {
    rows.push([group.heading ?? ''])
    if (group.items.length === 0 && group.empty) rows.push([`– ${group.empty}`])
    for (const sub of group.items) rows.push([`– ${sub.text}`])
  }
  return rows
}

function sectionRows(section: SummarySection): string[][] {
  const rows: string[][] = section.notes.map((n) => [n])
  if (section.alert) rows.push([section.alert])
  if (section.items.length === 0 && section.empty) rows.push([section.empty])
  for (const item of section.items) rows.push(...itemRows(item))
  return rows
}

/**
 * The summary as the request `table`, within the backend limits: cells are cut, and when the rows
 * or the total text would exceed them the table ends with a «truncated» row instead of failing.
 */
export function buildPdfTable(
  title: string,
  sections: readonly SummarySection[],
  t: Translate,
): PdfTable {
  const notice = t('editor.export.tableTruncated')
  const maxRows = PDF_LIMITS.rows - 1
  const maxChars = PDF_LIMITS.tableChars - PDF_LIMITS.cellChars - chars(title)
  let rowCount = 0
  let charCount = 0
  let truncated = false
  const out: PdfTable['sections'] = []
  for (const section of sections.slice(0, PDF_LIMITS.sections)) {
    if (truncated) break
    const rows: string[][] = []
    charCount += chars(section.heading)
    for (const raw of sectionRows(section)) {
      const row = raw.slice(0, PDF_LIMITS.cells).map((c) => clip(c, PDF_LIMITS.cellChars))
      const size = row.reduce((sum, c) => sum + chars(c), 0)
      if (rowCount + 1 > maxRows || charCount + size > maxChars) {
        truncated = true
        break
      }
      rows.push(row)
      rowCount++
      charCount += size
    }
    out.push({ heading: section.heading, rows })
  }
  if (truncated || sections.length > PDF_LIMITS.sections) {
    const last = out[out.length - 1]
    if (last) last.rows.push([notice])
  }
  return { title, sections: out }
}

/** Paper size in millimetres, portrait. */
const PAPER_MM: Record<PdfPaper, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
}
/** Page margins in mm; the bottom one holds the stamp. Mirrors `backend/src/Pdf/PageGeometry.php`. */
export const PDF_PAGE_MARGINS_MM = { side: 10, top: 10, bottom: 18 } as const

/** Scale (printed mm per drawing mm) of a drawing of `w` × `h` mm fitted to the printable area. */
export function printScale(
  drawing: { w: number; h: number },
  paper: PdfPaper,
  orientation: PdfOrientation,
): number {
  const p = PAPER_MM[paper]
  const [pw, ph] = orientation === 'portrait' ? [p.w, p.h] : [p.h, p.w]
  const availW = pw - 2 * PDF_PAGE_MARGINS_MM.side
  const availH = ph - PDF_PAGE_MARGINS_MM.top - PDF_PAGE_MARGINS_MM.bottom
  return Math.min(availW / drawing.w, availH / drawing.h)
}

/** «1:4» for a reduction, «2:1» for an enlargement. */
export function formatScale(scale: number): string {
  return scale >= 1 ? `${Math.round(scale * 10) / 10}:1` : `1:${Math.round(1 / scale)}`
}

/** Below this scale a drawing is hard to read on A4 (1:4). */
export const MIN_A4_SCALE = 1 / 4

/** The dialog's initial choice: the orientation of the drawing, A3 when A4 would print below ~1:4. */
export function suggestPaper(drawing: { w: number; h: number }): {
  paper: PdfPaper
  orientation: PdfOrientation
} {
  const orientation: PdfOrientation = drawing.w >= drawing.h ? 'landscape' : 'portrait'
  return {
    orientation,
    paper: printScale(drawing, 'A4', orientation) < MIN_A4_SCALE ? 'A3' : 'A4',
  }
}

/**
 * The fallback download name `<panel name>_<dd-mm-yyyy_HH-ii>.pdf` in the local time of `now`
 * (the server names the file the same way). `/`, `\`, `"` and control characters are removed
 * from the name.
 */
export function pdfFileName(panelName: string, now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${p(now.getDate())}-${p(now.getMonth() + 1)}-${now.getFullYear()}_${p(now.getHours())}-${p(now.getMinutes())}`
  const name = panelName.replace(/[/\\"\u0000-\u001f\u007f]/g, '')
  return `${name}_${stamp}.pdf`
}
