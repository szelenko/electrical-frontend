/** Orchestrates a PDF export of the saved panel: schematic, table, request, download, error texts. */
import { describeError } from '@/api/errorMessages'
import { pdfApi, type PdfFile } from '@/api/pdf'
import { ApiError } from '@/api/problem'
import type { PanelContent, ShortCircuit } from '@/domain/panelContent'
import {
  PDF_LIMITS,
  buildPdfTable,
  pdfFileName,
  type PdfOrientation,
  type PdfPaper,
} from '@/domain/pdfExport'
import { buildSummary } from '@/domain/panelSummary'
import type { Translate } from '@/domain/translate'
import { violationText, type ViolationInfo } from '@/domain/violation'
import { printBounds } from './printStyles'
import { renderSchematicSvg } from './printSvg'

/** The size in millimetres the PDF fits to the page: the drawing (with outside bends) and its print padding. */
export function drawingSizeMm(content: PanelContent): { w: number; h: number } {
  const { w, h } = printBounds(content)
  return { w, h }
}

export interface PdfExportInput {
  panelId: string
  panelName: string
  /** The saved version: the request fails with 409 when it is stale. */
  version: number
  /** The saved content and the server's short circuits for it. */
  content: PanelContent
  shortCircuits: readonly ShortCircuit[]
  paper: PdfPaper
  orientation: PdfOrientation
}

/** Builds the request from the saved content and sends it; resolves with the PDF to download. */
export async function exportPanelPdf(input: PdfExportInput, t: Translate): Promise<PdfFile> {
  const svg = renderSchematicSvg(input.content, input.shortCircuits)
  if (new TextEncoder().encode(svg).length > PDF_LIMITS.svgBytes) {
    // the server would answer the same 422; no need to upload it
    throw new ApiError({
      status: 422,
      type: 'validation',
      message: 'The schematic is too large',
      violationDetails: {
        svg: [
          {
            code: 'pdf.svg_too_large',
            message: 'The schematic is too large',
            parameters: { max: PDF_LIMITS.svgBytes },
          },
        ],
      },
    })
  }
  const table = buildPdfTable(
    t('panels.view.showTable'),
    buildSummary(input.content, input.shortCircuits, t),
    t,
  )
  return pdfApi.export(
    input.panelId,
    {
      version: input.version,
      paper: input.paper,
      orientation: input.orientation,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
      svg,
      table,
    },
    pdfFileName(input.panelName, new Date()),
  )
}

/** Saves the PDF through a temporary link (the browser's download). */
export function downloadPdf(file: PdfFile): void {
  const url = URL.createObjectURL(new Blob([file.blob], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = file.filename
  document.body.append(link)
  link.click()
  link.remove()
  // some browsers read the URL after the click returns: release it later
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** The user-facing text of a failed export (409 is handled by the caller: the conflict flow). */
export function describeExportError(error: unknown, t: Translate): string {
  if (!(error instanceof ApiError)) return t('errors.api.default')
  switch (error.status) {
    case 413:
      return t('errors.pdf.tooLarge')
    case 429:
      return error.retryAfter === null
        ? t('errors.pdf.rateLimited')
        : t('errors.pdf.rateLimitedAfter', { seconds: error.retryAfter })
    case 502:
      return t('errors.pdf.renderFailed')
    case 422: {
      const details: ViolationInfo[] = Object.values(error.violationDetails).flat()
      return details.length > 0
        ? details.map((d) => violationText(d, t)).join(' ')
        : describeError(error, t)
    }
    default:
      return describeError(error, t)
  }
}
