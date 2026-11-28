import { apiRequest } from './client'
import type { components } from './schema'
import { ApiError } from './problem'
import { PDF_LIMITS, type PdfOrientation, type PdfPaper, type PdfTable } from '@/domain/pdfExport'

type Schemas = components['schemas']

/** The request body of `POST /panels/{id}/pdf` (see `panel-domain`, "PDF export"). */
export type PdfExportRequest = Schemas['Panel.ExportPdfInput']

// Compile-time guard: the domain unions and the table must stay equal to the generated schema.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
const _paperMatches: Equal<PdfPaper, PdfExportRequest['paper']> = true
const _orientationMatches: Equal<PdfOrientation, PdfExportRequest['orientation']> = true
const _tableMatches: Equal<PdfTable, PdfExportRequest['table']> = true
void _paperMatches
void _orientationMatches
void _tableMatches

export interface PdfFile {
  blob: Blob
  filename: string
}

/**
 * The file name of a `Content-Disposition` header (`filename*=UTF-8''…` wins over `filename="…"`);
 * `fallback` when the header is missing (a cross-origin response hides it unless the API exposes it).
 */
export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (header === null) return fallback
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim())
    } catch {
      // malformed escape: use the plain name
    }
  }
  const quoted = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(header)
  if (quoted?.[1]) return quoted[1].replace(/\\(.)/g, '$1')
  const bare = /filename\s*=\s*([^;]+)/i.exec(header)
  return bare?.[1] ? bare[1].trim() : fallback
}

export const pdfApi = {
  /** Renders the saved panel; 409 `panel_version_conflict`, 422 `pdf.*` violations, 413 / 429 / 502. */
  async export(id: string, request: PdfExportRequest, fallbackName: string): Promise<PdfFile> {
    const body = JSON.stringify(request)
    if (new TextEncoder().encode(body).length > PDF_LIMITS.bodyBytes) {
      // the same answer the ingress would give, without uploading megabytes first
      throw new ApiError({ status: 413, type: 'unknown', message: 'Request body too large' })
    }
    const { data, headers } = await apiRequest<Blob>(`/panels/${encodeURIComponent(id)}/pdf`, {
      method: 'POST',
      rawBody: body,
      accept: 'application/pdf',
      responseType: 'blob',
    })
    return {
      blob: data,
      filename: filenameFromDisposition(headers?.get('Content-Disposition') ?? null, fallbackName),
    }
  },
}
