/** Print bounds, the download link and the time zone of the PDF export request. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildWorld, content, cw, id, inputCable, panelWire } from '@/domain/__tests__/helpers'
import { computeLayout, viewBounds } from '@/domain/geometry'
import type { PanelContent } from '@/domain/panelContent'
import { t } from '@/i18n'
import { routeFetch } from '@/test/http'
import { downloadPdf, exportPanelPdf } from '../pdfExport'
import { PRINT_PAD_MM, printBounds } from '../printStyles'
import { renderSchematicSvg } from '../printSvg'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const withBend = (c: PanelContent, bend: { x: number; y: number }): PanelContent => ({
  ...c,
  wires: [{ ...c.wires[0]!, bends: [bend] }, ...c.wires.slice(1)],
})
const viewBox = (svg: string) =>
  new DOMParser()
    .parseFromString(svg, 'image/svg+xml')
    .documentElement.getAttribute('viewBox')!
    .split(' ')
    .map(Number) as [number, number, number, number]

describe('printBounds', () => {
  const panels: [string, PanelContent][] = [
    ['an empty panel', content()],
    ['the sample panel', buildWorld()],
    [
      'a bend far outside to the right and bottom',
      withBend(buildWorld(), { x: 40_000, y: 30_000 }),
    ],
    ['a bend outside to the left and top', withBend(buildWorld(), { x: -3000, y: -2000 })],
  ]

  it('has a 5 mm print pad', () => {
    expect(PRINT_PAD_MM).toBe(5)
  })

  it.each(panels)('adds the pad on each side of the view bounds: %s', (_name, c) => {
    const b = viewBounds(computeLayout(c), c.wires)
    const p = printBounds(c)
    expect(p.x).toBeCloseTo(b.x / 10 - 5, 9)
    expect(p.y).toBeCloseTo(b.y / 10 - 5, 9)
    expect(p.w).toBeCloseTo(b.w / 10 + 10, 9)
    expect(p.h).toBeCloseTo(b.h / 10 + 10, 9)
    // the pad lies on every side: the far edges are the bounds' edges plus 5 mm
    expect(p.x + p.w).toBeCloseTo((b.x + b.w) / 10 + 5, 9)
    expect(p.y + p.h).toBeCloseTo((b.y + b.h) / 10 + 5, 9)
  })

  it.each(panels)('is the root viewBox of the rendered schematic: %s', (_name, c) => {
    const p = printBounds(c)
    const [x, y, w, h] = viewBox(renderSchematicSvg(c, []))
    expect(x).toBeCloseTo(p.x, 3)
    expect(y).toBeCloseTo(p.y, 3)
    expect(w).toBeCloseTo(p.w, 3)
    expect(h).toBeCloseTo(p.h, 3)
  })

  it('grows with a bend outside the sheet and never shrinks below the sheet', () => {
    const base = printBounds(buildWorld())
    const far = printBounds(withBend(buildWorld(), { x: 40_000, y: 30_000 }))
    expect(far.w).toBeGreaterThan(base.w)
    expect(far.h).toBeGreaterThan(base.h)
    const left = printBounds(withBend(buildWorld(), { x: -3000, y: -2000 }))
    expect(left.x).toBeLessThan(base.x)
    expect(left.y).toBeLessThan(base.y)
  })
})

describe('downloadPdf', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }),
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  it('wraps the data in a Blob of type application/pdf, whatever type the response had', () => {
    downloadPdf({
      blob: new Blob(['%PDF-1.7'], { type: 'application/octet-stream' }),
      filename: 'a.pdf',
    })
    const made = vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob
    expect(made).toBeInstanceOf(Blob)
    expect(made.type).toBe('application/pdf')
    expect(made.size).toBe('%PDF-1.7'.length)
  })

  it('also types a blob that had no type', () => {
    downloadPdf({ blob: new Blob(['x']), filename: 'a.pdf' })
    expect((vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob).type).toBe('application/pdf')
  })

  it('revokes the URL after 60 s, not at once and not a tick before', () => {
    vi.useFakeTimers()
    downloadPdf({ blob: new Blob(['x']), filename: 'a.pdf' })
    vi.advanceTimersByTime(0)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(59_999)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
  })

  it('leaves no link in the document', () => {
    downloadPdf({ blob: new Blob(['x']), filename: 'a.pdf' })
    expect(document.body.querySelector('a')).toBeNull()
  })
})

describe('the time zone of the export request', () => {
  const input = () => ({
    panelId: 'p1',
    panelName: 'Щит',
    version: 1,
    content: content({
      inputCables: [inputCable(1, [2, 3])],
      wires: [panelWire(30, cw(id(2)), cw(id(3)))],
    }),
    shortCircuits: [],
    paper: 'A4' as const,
    orientation: 'landscape' as const,
  })
  const sentTimeZone = (calls: { init: RequestInit }[]) =>
    JSON.parse(calls[0]!.init.body as string).timeZone as unknown

  /** An `Intl.DateTimeFormat` whose resolved options come from `resolved`; formatting still works. */
  function mockIntl(resolved: () => { timeZone?: string }) {
    const Real = Intl.DateTimeFormat
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
      this: unknown,
      ...args: ConstructorParameters<typeof Intl.DateTimeFormat>
    ) {
      const real = new Real(...args)
      return new Proxy(real, {
        get: (target, prop) =>
          prop === 'resolvedOptions'
            ? () => ({ ...target.resolvedOptions(), ...resolved() })
            : (
                target[prop as keyof typeof target] as unknown as (...a: unknown[]) => unknown
              )?.bind?.(target),
      })
    } as never)
  }
  const pdf = () =>
    new Response('%PDF', { status: 200, headers: { 'Content-Type': 'application/pdf' } })

  it('falls back to UTC when the browser reports none', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': pdf })
    mockIntl(() => ({ timeZone: undefined }))
    await exportPanelPdf(input(), t)
    expect(sentTimeZone(calls)).toBe('UTC')
  })

  it('sends a reported zone unchanged: Europe/Kiev is not renamed or normalised', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': pdf })
    mockIntl(() => ({ timeZone: 'Europe/Kiev' }))
    await exportPanelPdf(input(), t)
    expect(sentTimeZone(calls)).toBe('Europe/Kiev')
  })

  it('sends America/Argentina/Buenos_Aires (several segments) unchanged', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': pdf })
    mockIntl(() => ({ timeZone: 'America/Argentina/Buenos_Aires' }))
    await exportPanelPdf(input(), t)
    expect(sentTimeZone(calls)).toBe('America/Argentina/Buenos_Aires')
  })
})
