import { apiRequest } from './client'
import { ApiError } from './problem'
import { filenameFromDisposition } from './pdf'
import type { components, operations, paths } from './schema'
import type { ViolationInfo } from '@/domain/violation'
import {
  CABLE_SIDES,
  OUTPUT_LOADS,
  type AccessoryPhases,
  type AccessoryType,
  type BusbarType,
  type Phases,
  type DeviceStyle,
  type OutputLoad,
  type CableSide,
  type LayoutVersion,
  type CableWire,
  type Endpoint,
  type NodeEndpoint,
  type PanelContent,
  type PanelElement,
  type Rail,
  type ShortCircuit,
  type TerminalBlock,
  type WireColour,
  type WireCrossSection,
} from '@/domain/panelContent'
import { mmToTenths, tenthsToMm } from '@/domain/geometry'
import { ACCESSORY_TYPES, BUSBAR_TYPES, DEVICE_STYLES } from '@/domain/limits'

type Schemas = components['schemas']

const LD = 'application/ld+json'
const MERGE_PATCH = 'application/merge-patch+json'

/** Every field is guaranteed by the schema; `deletedAt` is `null` for active panels. */
export type PanelListItem = Schemas['Panel.PanelListItem']

export interface Panel extends PanelListItem {
  content: PanelContent
  shortCircuits: ShortCircuit[]
}

export interface PanelPage {
  items: PanelListItem[]
  totalItems: number
}

// Compile-time guard: the domain unions must stay equal to the generated enums.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
const _colourMatches: Equal<WireColour, NonNullable<Schemas['CableWireDto']['colour']>> = true
const _crossSectionMatches: Equal<
  WireCrossSection,
  NonNullable<Schemas['WireDto']['crossSection']>
> = true
void _colourMatches
void _crossSectionMatches

type PayloadEndpoint = Schemas['EndpointDto']
type PayloadBlock = Schemas['TerminalBlockDto']
type PayloadElement = Schemas['ElementDto']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Thrown when the server omits a field it guarantees; never papered over with a default. */
export class InvalidPayloadError extends Error {
  constructor(what: string) {
    super(`Invalid panel payload: missing ${what}`)
    this.name = 'InvalidPayloadError'
  }
}

/** Runtime payload-integrity check: rejects `undefined` and `null` (unused endpoint fields arrive as `null`). */
function req<T>(value: T | null | undefined, what: string): T {
  if (value === undefined || value === null) throw new InvalidPayloadError(what)
  return value
}

/** A cable side: one of the four allowed values, anything else is an invalid payload. */
function cableSide(value: unknown, what: string): CableSide {
  const side = CABLE_SIDES.find((s) => s === value)
  if (!side) throw new InvalidPayloadError(what)
  return side
}

/** A field that is always present but may be `null`; `undefined` means the server omitted it. */
function nullable<T>(value: T | null | undefined, what: string): T | null {
  if (value === undefined) throw new InvalidPayloadError(what)
  return value
}

function list<T>(value: T[] | undefined, what: string): T[] {
  if (!Array.isArray(value)) throw new InvalidPayloadError(what)
  return value
}

function normalizeListItem(raw: PanelListItem): PanelListItem {
  if (!isRecord(raw)) throw new InvalidPayloadError('panel list item')
  return {
    id: req(raw.id, 'id'),
    name: req(raw.name, 'name'),
    version: req(raw.version, 'version'),
    createdAt: req(raw.createdAt, 'createdAt'),
    updatedAt: req(raw.updatedAt, 'updatedAt'),
    deletedAt: nullable(raw.deletedAt, 'deletedAt'),
  }
}

/** A layout version of the payload: 1 or 2, anything else is an invalid payload. */
function layoutVersion(value: number | undefined): LayoutVersion {
  if (value === 1 || value === 2) return value
  throw new InvalidPayloadError('layoutVersion')
}

/** An output cable load: one of the allowed values, anything else is an invalid payload. */
function outputLoad(value: unknown): OutputLoad {
  const load = OUTPUT_LOADS.find((l) => l === value)
  if (!load) throw new InvalidPayloadError('output cable load')
  return load
}

/** A device style: one of the known values, anything else (a newer backend) is an invalid payload. */
function deviceStyle(value: unknown): DeviceStyle {
  const style = DEVICE_STYLES.find((s) => s === value)
  if (!style) throw new InvalidPayloadError('element style')
  return style
}

function busbarType(value: unknown): BusbarType {
  const type = BUSBAR_TYPES.find((s) => s === value)
  if (!type) throw new InvalidPayloadError('busbar type')
  return type
}

/** Phases of an ATS: a missing or null value is 1 (old payloads); any other value is kept for `validateContent`. */
function atsPhases(value: unknown): Phases {
  if (value === undefined || value === null) return 1
  return value as Phases // an unexpected number is reported by `validateContent`
}

function accessoryType(value: unknown): AccessoryType {
  const type = ACCESSORY_TYPES.find((s) => s === value)
  if (!type) throw new InvalidPayloadError('element accessoryType')
  return type
}

/** Phases of an accessory: 1, 3 or null; kept as sent otherwise so that `validateContent` can report it. */
function accessoryPhases(value: unknown): AccessoryPhases | null {
  if (value === undefined || value === null) return null
  return value as AccessoryPhases // an unexpected number is reported by `validateContent`
}

/** Fields only an accessory carries; kept on other kinds only when the payload sent them non-null. */
function strayAccessoryFields(raw: PayloadElement) {
  return {
    ...(raw.accessoryType != null ? { accessoryType: raw.accessoryType } : {}),
    ...(raw.phases != null ? { phases: raw.phases } : {}),
  }
}

function normalizeCableWires(raw: Schemas['CableWireDto'][] | undefined): CableWire[] {
  return list(raw, 'cable wires').map((w) => ({
    id: req(w.id, 'cable wire id'),
    colour: req(w.colour, 'cable wire colour'),
  }))
}

function normalizeEndpoint(raw: PayloadEndpoint | undefined): Endpoint {
  const e = req(raw, 'wire endpoint')
  switch (e.kind) {
    case 'pole':
      return {
        kind: 'pole',
        elementId: req(e.elementId, 'endpoint elementId'),
        poleIndex: req(e.poleIndex, 'endpoint poleIndex'),
        side: req(e.side, 'endpoint side'),
      }
    case 'terminal':
      return {
        kind: 'terminal',
        terminalBlockId: req(e.terminalBlockId, 'endpoint terminalBlockId'),
        terminalIndex: req(e.terminalIndex, 'endpoint terminalIndex'),
        contactSide: req(e.contactSide, 'endpoint contactSide'),
      }
    case 'cableWire':
      return { kind: 'cableWire', cableWireId: req(e.cableWireId, 'endpoint cableWireId') }
    case 'busbar':
      return {
        kind: 'busbar',
        busbarId: req(e.busbarId, 'endpoint busbarId'),
        feedIndex: req(e.feedIndex, 'endpoint feedIndex'),
      }
    default:
      throw new InvalidPayloadError('endpoint kind')
  }
}

/** A short-circuit terminal: the backend strips the contact side, so none is required. */
function normalizeNodeEndpoint(raw: PayloadEndpoint | undefined): NodeEndpoint {
  const e = req(raw, 'short circuit terminal')
  if (e.kind === 'terminal') {
    return {
      kind: 'terminal',
      terminalBlockId: req(e.terminalBlockId, 'endpoint terminalBlockId'),
      terminalIndex: req(e.terminalIndex, 'endpoint terminalIndex'),
    }
  }
  return normalizeEndpoint(e) as Exclude<Endpoint, { kind: 'terminal' }>
}

function normalizeElement(raw: PayloadElement): PanelElement {
  const base = {
    id: req(raw.id, 'element id'),
    offsetModules: req(raw.offsetModules, 'element offsetModules'),
    widthModules: req(raw.widthModules, 'element widthModules'),
    label: req(raw.label, 'element label'),
    marking: req(raw.marking, 'element marking'),
    sidesSwapped: req(raw.sidesSwapped, 'element sidesSwapped'),
  }
  switch (raw.kind) {
    case 'device':
      return {
        ...base,
        kind: 'device',
        style: deviceStyle(raw.style),
        on: req(raw.on, 'element on'),
        poles: list(raw.poles ?? undefined, 'element poles').map((p) => ({
          transit: req(p.transit, 'pole transit'),
        })),
        // kept as sent so that `validateContent` can report a device that carries a state
        state: (raw.state ?? null) as null,
        ...strayAccessoryFields(raw),
      }
    case 'ats':
      return {
        ...base,
        kind: 'ats',
        // kept as sent so that `validateContent` can report an ATS that carries a style
        style: (raw.style ?? null) as null,
        state: req(raw.state, 'element state'),
        // kept as sent so that `validateContent` can report an ATS that carries poles or an on flag
        on: (raw.on ?? null) as null,
        poles: (raw.poles ?? null) as null,
        phases: atsPhases(raw.phases),
        ...(raw.accessoryType != null ? { accessoryType: raw.accessoryType } : {}),
      }
    case 'accessory':
      return {
        ...base,
        kind: 'accessory',
        accessoryType: accessoryType(raw.accessoryType),
        phases: accessoryPhases(raw.phases),
        // kept as sent so that `validateContent` can report an accessory that carries them
        style: (raw.style ?? null) as null,
        state: (raw.state ?? null) as null,
        on: (raw.on ?? null) as null,
        poles: (raw.poles ?? null) as null,
      }
    default:
      throw new InvalidPayloadError('element kind')
  }
}

function normalizeBlock(raw: PayloadBlock): TerminalBlock {
  return {
    id: req(raw.id, 'terminal block id'),
    offsetModules: req(raw.offsetModules, 'terminal block offsetModules'),
    widthModules: req(raw.widthModules, 'terminal block widthModules'),
    terminalCount: req(raw.terminalCount, 'terminal block terminalCount'),
    colour: nullable(raw.colour, 'terminal block colour'),
    label: req(raw.label, 'terminal block label'),
  }
}

function normalizeRail(raw: Schemas['RailDto']): Rail {
  return {
    id: req(raw.id, 'rail id'),
    spacingMm: req(raw.spacingMm, 'rail spacingMm'),
    elements: list(raw.elements, 'rail elements').map(normalizeElement),
    terminalBlocks: list(raw.terminalBlocks, 'rail terminalBlocks').map(normalizeBlock),
    busbars: list(raw.busbars, 'rail busbars').map((b) => ({
      id: req(b.id, 'busbar id'),
      type: busbarType(b.type),
      colour: nullable(b.colour, 'busbar colour'),
      firstElementId: req(b.firstElementId, 'busbar firstElementId'),
      count: req(b.count, 'busbar count'),
    })),
  }
}

/** Payload (mm, one decimal) to the editor model (bends in integer tenths of a millimetre). */
export function normalizeContent(content: Schemas['PanelContent']): PanelContent {
  return {
    layoutVersion: layoutVersion(content.layoutVersion),
    railWidthModules: req(content.railWidthModules, 'railWidthModules'),
    inputCableSide: cableSide(content.inputCableSide, 'inputCableSide'),
    outputCableSide: cableSide(content.outputCableSide, 'outputCableSide'),
    inputCables: list(content.inputCables, 'inputCables').map((c) => ({
      id: req(c.id, 'input cable id'),
      label: req(c.label, 'input cable label'),
      voltage: req(c.voltage, 'input cable voltage'),
      frequency: req(c.frequency, 'input cable frequency'),
      crossSection: req(c.crossSection, 'input cable crossSection'),
      wires: normalizeCableWires(c.wires),
    })),
    outputCables: list(content.outputCables, 'outputCables').map((c) => ({
      id: req(c.id, 'output cable id'),
      label: req(c.label, 'output cable label'),
      description: req(c.description, 'output cable description'),
      load: outputLoad(c.load),
      wires: normalizeCableWires(c.wires),
    })),
    terminalRow: list(content.terminalRow, 'terminalRow').map(normalizeBlock),
    bottomTerminalRow: list(content.bottomTerminalRow, 'bottomTerminalRow').map(normalizeBlock),
    rails: list(content.rails, 'rails').map(normalizeRail),
    wires: list(content.wires, 'wires').map((w) => ({
      id: req(w.id, 'wire id'),
      colour: req(w.colour, 'wire colour'),
      crossSection: req(w.crossSection, 'wire crossSection'),
      start: normalizeEndpoint(w.start),
      end: normalizeEndpoint(w.end),
      bends: list(w.bends, 'wire bends').map((b) => ({
        x: mmToTenths(req(b.x, 'bend x')),
        y: mmToTenths(req(b.y, 'bend y')),
      })),
    })),
  }
}

export function normalizePanel(raw: Schemas['Panel']): Panel {
  return {
    ...normalizeListItem(raw),
    content: normalizeContent(req(raw.content, 'content')),
    shortCircuits: list(raw.shortCircuits, 'shortCircuits').map((g) => ({
      sources: list(g.sources, 'short circuit sources'),
      wireIds: list(g.wireIds, 'short circuit wireIds'),
      terminals: list(g.terminals, 'short circuit terminals').map(normalizeNodeEndpoint),
    })),
  }
}

function endpointPayload(e: Endpoint): PayloadEndpoint {
  switch (e.kind) {
    case 'pole':
      return {
        kind: 'pole',
        elementId: e.elementId,
        poleIndex: e.poleIndex,
        side: e.side,
        contactSide: null,
      }
    case 'terminal':
      return {
        kind: 'terminal',
        terminalBlockId: e.terminalBlockId,
        terminalIndex: e.terminalIndex,
        contactSide: e.contactSide,
      }
    case 'cableWire':
      return { kind: 'cableWire', cableWireId: e.cableWireId, contactSide: null }
    case 'busbar':
      return { kind: 'busbar', busbarId: e.busbarId, feedIndex: e.feedIndex, contactSide: null }
  }
}

function elementPayload(e: PanelElement): PayloadElement {
  const base = {
    kind: e.kind,
    id: e.id,
    offsetModules: e.offsetModules,
    widthModules: e.widthModules,
    label: e.label,
    marking: e.marking,
    sidesSwapped: e.sidesSwapped,
  }
  const none = { accessoryType: null, phases: null }
  switch (e.kind) {
    case 'device':
      return {
        ...base,
        ...none,
        style: e.style,
        on: e.on,
        poles: e.poles.map((p) => ({ transit: p.transit })),
        state: null,
      }
    case 'ats':
      return {
        ...base,
        accessoryType: null,
        phases: e.phases,
        style: null,
        on: null,
        poles: null,
        state: e.state,
      }
    case 'accessory':
      return {
        ...base,
        accessoryType: e.accessoryType,
        phases: e.phases,
        style: null,
        on: null,
        poles: null,
        state: null,
      }
  }
}

/** Editor model to the PUT payload; bends are always sent (mm, one decimal). */
export function contentToPayload(content: PanelContent): Schemas['PanelContent'] {
  const payload: Schemas['PanelContent'] = {
    layoutVersion: content.layoutVersion,
    railWidthModules: content.railWidthModules,
    inputCableSide: content.inputCableSide,
    outputCableSide: content.outputCableSide,
    inputCables: content.inputCables.map((c) => ({ ...c, wires: c.wires.map((w) => ({ ...w })) })),
    outputCables: content.outputCables.map((c) => ({
      ...c,
      wires: c.wires.map((w) => ({ ...w })),
    })),
    terminalRow: content.terminalRow.map((b) => ({ ...b })),
    bottomTerminalRow: content.bottomTerminalRow.map((b) => ({ ...b })),
    rails: content.rails.map((r) => ({
      id: r.id,
      spacingMm: r.spacingMm,
      elements: r.elements.map(elementPayload),
      terminalBlocks: r.terminalBlocks.map((b) => ({ ...b })),
      busbars: r.busbars.map((b) => ({
        id: b.id,
        type: b.type,
        colour: b.colour,
        firstElementId: b.firstElementId,
        count: b.count,
      })),
    })),
    wires: content.wires.map((w) => ({
      id: w.id,
      colour: w.colour,
      crossSection: w.crossSection,
      start: endpointPayload(w.start),
      end: endpointPayload(w.end),
      bends: w.bends.map((b) => ({ x: tenthsToMm(b.x), y: tenthsToMm(b.y) })),
    })),
  }
  return payload
}

/** Reads a collection; handles both `member`/`hydra:member` and `totalItems`/`hydra:totalItems`, or a plain array. */
export function parseCollection(data: unknown): PanelPage {
  let members: unknown = data
  let total: unknown
  if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
    const record: Record<string, unknown> = { ...data }
    members = record.member ?? record['hydra:member']
    total = record.totalItems ?? record['hydra:totalItems']
  }
  const items: PanelListItem[] = Array.isArray(members) ? members.map(normalizeListItem) : []
  return { items, totalItems: typeof total === 'number' ? total : items.length }
}

const enc = encodeURIComponent

/** Server limit of a panel file (`POST /panels/import`). */
export const IMPORT_MAX_BYTES = 6 * 1024 * 1024

/** Server limit of a bulk import archive (`POST /panels/import` with `application/zip`). */
export const IMPORT_ARCHIVE_MAX_BYTES = 50 * 1024 * 1024

type BulkImportBody =
  paths['/api/v1/panels/import']['post']['responses'][200]['content']['application/json']
type BulkImportApiItem = BulkImportBody['results'][number]
type ImportedApiItem = Extract<BulkImportApiItem, { status: 'imported' }>
type FailedApiItem = Extract<BulkImportApiItem, { status: 'failed' }>

/** A violation as the API reports it (the generated `parameters` type is `Record<string, never>`: widened here). */
export type ImportViolation = Omit<FailedApiItem['violations'][number], 'parameters'> & {
  parameters?: ViolationInfo['parameters']
  /** Id of the offending panel item, if it has one. */
  id?: string
}

export type BulkImportedItem = Omit<ImportedApiItem, 'panel'> & {
  panel: Pick<ImportedApiItem['panel'], 'id' | 'name' | 'version' | 'shortCircuitCount'>
}
export type BulkFailedItem = Omit<FailedApiItem, 'violations'> & { violations: ImportViolation[] }
/** An item of an unexpected shape: reported as failed, never thrown. */
export interface BulkMalformedItem {
  file: string
  status: 'malformed'
}
export type BulkImportResultItem = BulkImportedItem | BulkFailedItem | BulkMalformedItem

export interface BulkImportResult {
  imported: number
  failed: number
  results: BulkImportResultItem[]
}

function parseViolation(raw: unknown): ImportViolation | null {
  if (!isRecord(raw) || typeof raw.code !== 'string' || typeof raw.message !== 'string') return null
  const { parameters } = raw
  return {
    code: raw.code,
    message: raw.message,
    propertyPath: typeof raw.propertyPath === 'string' ? raw.propertyPath : '',
    ...(Array.isArray(parameters) || isRecord(parameters)
      ? { parameters: parameters as ViolationInfo['parameters'] }
      : {}),
    ...(typeof raw.id === 'string' ? { id: raw.id } : {}),
  }
}

function parseBulkItem(raw: unknown): BulkImportResultItem {
  const file = isRecord(raw) && typeof raw.file === 'string' ? raw.file : ''
  const malformed: BulkMalformedItem = { file, status: 'malformed' }
  if (!isRecord(raw) || file === '') return malformed
  if (raw.status === 'imported') {
    const p = raw.panel
    if (
      !isRecord(p) ||
      typeof p.id !== 'string' ||
      typeof p.name !== 'string' ||
      typeof p.version !== 'number' ||
      typeof p.shortCircuitCount !== 'number'
    ) {
      return malformed
    }
    return {
      file,
      status: 'imported',
      panel: { id: p.id, name: p.name, version: p.version, shortCircuitCount: p.shortCircuitCount },
    }
  }
  if (raw.status === 'failed' && Array.isArray(raw.violations)) {
    const violations = raw.violations.map(parseViolation)
    if (violations.every((v) => v !== null)) {
      // the server lists at most 20 violations and reports the total separately
      const total = typeof raw.violationCount === 'number' ? raw.violationCount : violations.length
      return {
        file,
        status: 'failed',
        violations,
        violationCount: Math.max(total, violations.length),
      }
    }
  }
  return malformed
}

/** Reads the 200 body of the bulk import; a malformed item is marked, a malformed body is an invalid payload. */
export function parseBulkImportResult(data: unknown): BulkImportResult {
  if (!isRecord(data) || !Array.isArray(data.results)) throw new InvalidPayloadError('results')
  const results = data.results.map(parseBulkItem)
  const imported = results.filter((r) => r.status === 'imported').length
  return { imported, failed: results.length - imported, results }
}

export interface PanelArchive extends PanelFile {
  /** Panels left out because they use the old layout (`X-Panels-Skipped`). */
  skipped: number
}

export interface PanelFile {
  blob: Blob
  filename: string
}

type EmptyTrashResponse =
  operations['api_panelstrash_delete']['responses'][200]['content']['application/json']

/** `remaining`: panels may still be in the trash (stopped early, or an error ended the run). */
export interface EmptyTrashResult {
  deleted: number
  remaining: boolean
  error: unknown
}

/** Safety cap of the repeated empty-trash calls. */
const EMPTY_TRASH_MAX_ROUNDS = 50

export const panelsApi = {
  async list(page: number): Promise<PanelPage> {
    const { data } = await apiRequest<unknown>(`/panels?page=${page}`, { accept: LD })
    return parseCollection(data)
  },

  async trash(page: number): Promise<PanelPage> {
    const { data } = await apiRequest<unknown>(`/panels/trash?page=${page}`, { accept: LD })
    return parseCollection(data)
  },

  async create(name: string): Promise<Panel> {
    const { data } = await apiRequest<Schemas['Panel']>('/panels', {
      method: 'POST',
      body: { name },
      accept: LD,
      contentType: LD,
    })
    return normalizePanel(data)
  },

  /** Downloads the SAVED panel as an exchange file; `version` (optional) must equal the stored one (else 409); 422 `export.*` violations, 404. */
  async exportFile(id: string, fallbackName = 'panel', version?: number): Promise<PanelFile> {
    const query = version === undefined ? '' : `?version=${version}`
    const { data, headers } = await apiRequest<Blob>(`/panels/${enc(id)}/export${query}`, {
      accept: 'application/json',
      responseType: 'blob',
    })
    return {
      blob: data,
      filename: filenameFromDisposition(
        headers?.get('Content-Disposition') ?? null,
        `${fallbackName}.json`,
      ),
    }
  },

  /** Creates a NEW panel from a panel file (raw body); 413 / 415, 422 `import.*` and content violations. */
  async importFile(file: File, locale: string): Promise<Panel> {
    if (file.size > IMPORT_MAX_BYTES) {
      // the same answer the server would give, without uploading the file first
      throw new ApiError({ status: 413, type: 'unknown', message: 'Request body too large' })
    }
    const { data } = await apiRequest<Schemas['Panel']>('/panels/import', {
      method: 'POST',
      rawBody: file, // the raw bytes: the server validates the encoding itself
      contentType: 'application/json',
      accept: LD,
      acceptLanguage: locale,
    })
    return normalizePanel(data)
  },

  /** Downloads every active panel as a zip; 422 `export.nothing_to_export`, 401, 429. */
  async exportAll(
    fallbackName = `electrical-panels-${new Date().toISOString().slice(0, 10)}.zip`,
  ): Promise<PanelArchive> {
    const { data, headers } = await apiRequest<Blob>('/panels/export', {
      accept: 'application/zip, application/problem+json',
      responseType: 'blob',
    })
    const skipped = Number(headers?.get('X-Panels-Skipped') ?? 0)
    return {
      blob: data,
      filename: filenameFromDisposition(headers?.get('Content-Disposition') ?? null, fallbackName),
      skipped: Number.isInteger(skipped) && skipped > 0 ? skipped : 0,
    }
  },

  /** Imports every panel file of a zip (raw body, ≤ 50 MiB); 413, 422 archive-level `import.*`. */
  async importArchive(file: File, locale: string): Promise<BulkImportResult> {
    if (file.size > IMPORT_ARCHIVE_MAX_BYTES) {
      throw new ApiError({ status: 413, type: 'unknown', message: 'Request body too large' })
    }
    const { data } = await apiRequest<unknown>('/panels/import', {
      method: 'POST',
      rawBody: file,
      contentType: 'application/zip',
      acceptLanguage: locale,
    })
    return parseBulkImportResult(data)
  },

  async get(id: string): Promise<Panel> {
    const { data } = await apiRequest<Schemas['Panel']>(`/panels/${enc(id)}`, { accept: LD })
    return normalizePanel(data)
  },

  /** Replaces the whole content (PUT); 409 `panel_version_conflict`, 422 violations mirror the payload paths. */
  async saveContent(id: string, version: number, content: PanelContent): Promise<Panel> {
    const body: Schemas['Panel.SavePanelContentInput'] = {
      version,
      content: contentToPayload(content),
    }
    const { data } = await apiRequest<Schemas['Panel']>(`/panels/${enc(id)}/content`, {
      method: 'PUT',
      body,
      accept: LD,
      contentType: LD,
    })
    return normalizePanel(data)
  },

  /** "Save as": creates a NEW panel from the given content; the source is untouched. 409 duplicate name, 422 name / content violations, 404 trashed or unknown source. */
  async copy(id: string, name: string, content: PanelContent): Promise<Panel> {
    const body: Schemas['Panel.CopyPanelInput'] = { name, content: contentToPayload(content) }
    const { data } = await apiRequest<Schemas['Panel']>(`/panels/${enc(id)}/copy`, {
      method: 'POST',
      body,
      accept: LD,
      contentType: LD,
    })
    return normalizePanel(data)
  },

  /**
   * Permanently deletes every trashed panel. The server works within a time budget, so the call is
   * repeated while it reports `remaining` (at most 50 rounds, stopping when a round deletes nothing).
   * Never throws: a failure mid-way (429, network) is returned with the count deleted so far.
   */
  async emptyTrash(): Promise<EmptyTrashResult> {
    let deleted = 0
    for (let round = 0; round < EMPTY_TRASH_MAX_ROUNDS; round++) {
      try {
        const { data } = await apiRequest<EmptyTrashResponse>('/panels/trash', { method: 'DELETE' })
        deleted += data.deleted
        if (!data.remaining) return { deleted, remaining: false, error: null }
        if (data.deleted === 0) break // no progress: do not spin
      } catch (error) {
        return { deleted, remaining: true, error }
      }
    }
    return { deleted, remaining: true, error: null }
  },

  async rename(id: string, name: string): Promise<Panel> {
    const { data } = await apiRequest<Schemas['Panel']>(`/panels/${enc(id)}`, {
      method: 'PATCH',
      body: { name },
      accept: LD,
      contentType: MERGE_PATCH,
    })
    return normalizePanel(data)
  },

  async remove(id: string): Promise<void> {
    await apiRequest<void>(`/panels/${enc(id)}`, { method: 'DELETE', accept: LD })
  },

  async restore(id: string): Promise<Panel> {
    const { data } = await apiRequest<Schemas['Panel']>(`/panels/${enc(id)}/restore`, {
      method: 'POST',
      accept: LD,
    })
    return normalizePanel(data)
  },

  async removePermanently(id: string): Promise<void> {
    await apiRequest<void>(`/panels/${enc(id)}/permanent`, { method: 'DELETE', accept: LD })
  },
}
