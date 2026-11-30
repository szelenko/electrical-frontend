import { computed, ref } from 'vue'
import { ApiError } from '@/api/problem'
import { describeError } from '@/api/errorMessages'
import { panelsApi, type ImportViolation, type PanelFile } from '@/api/panels'
import type { MessageKey, TranslateParams } from '@/domain/translate'
import { violationParameters, violationText, type ViolationInfo } from '@/domain/violation'
import { t } from '@/i18n'

/** Saves a blob through a temporary object URL. */
function saveBlob(file: PanelFile): void {
  const url = URL.createObjectURL(file.blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.filename
  document.body.append(link)
  link.click()
  link.remove()
  // some browsers read the URL after the click returns: release it later
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Downloads the saved panel (optionally a given stored version) as an exchange file and returns the file name. */
export async function downloadPanelFile(
  id: string,
  name: string,
  version?: number,
): Promise<string> {
  const file = await panelsApi.exportFile(id, name, version)
  saveBlob(file)
  return file.filename
}

const JSON_TYPES = ['object', 'array', 'string', 'integer', 'boolean'] as const

/** A violation text with the file-specific refinements (JSON type names, restore hint in the trash). */
function fileViolationText(d: ViolationInfo, trashed: boolean): string {
  if (d.code === 'export.layout_outdated' && trashed) return t('panels.file.outdatedTrashed')
  if (d.code === 'import.archive_too_large') {
    const max = violationParameters(d.parameters).max
    if (typeof max === 'number') {
      const size = t('panels.file.sizeMiB', { size: Math.round((max / 1_048_576) * 10) / 10 })
      return violationText({ ...d, parameters: { max: size } }, t)
    }
  }
  if (d.code === 'import.invalid_type') {
    const expected = violationParameters(d.parameters).expected
    const type = JSON_TYPES.find((x) => x === expected)
    if (type !== undefined) {
      return violationText({ ...d, parameters: { expected: t(`domain.jsonType.${type}`) } }, t)
    }
  }
  return violationText(d, t)
}

/** Most violation lines shown per failed file; the rest is summarised. */
const MAX_VIOLATION_LINES = 10

function capLines(lines: string[], total: number = lines.length): string[] {
  if (total <= MAX_VIOLATION_LINES) return lines
  const more = total - MAX_VIOLATION_LINES
  return [...lines.slice(0, MAX_VIOLATION_LINES), t('panels.file.moreViolations', { n: more })]
}

/**
 * The user-facing lines of a failed import / export: one per violation (with its path inside the
 * file when there is one, at most 10), or a single message for a transport-level error.
 */
export function describeFileError(
  error: unknown,
  options: { trashed?: boolean; archive?: boolean } = {},
): string[] {
  if (!(error instanceof ApiError)) return [t('errors.api.default')]
  switch (error.status) {
    case 413:
      return [t(options.archive === true ? 'panels.file.tooLargeBulk' : 'panels.file.tooLarge')]
    case 415:
      return [t('panels.file.unsupportedType')]
    case 422: {
      const lines = Object.entries(error.violationDetails).flatMap(([path, details]) =>
        details.map((d) => {
          const text = fileViolationText(d, options.trashed === true)
          return path === '' ? text : `${path}: ${text}`
        }),
      )
      return lines.length > 0 ? capLines(lines) : [describeError(error, t)]
    }
    default:
      return [describeError(error, t)]
  }
}

/** Why a file (or archive entry) was not imported; kept raw and translated at render time. */
export type FailureReason =
  | { type: 'error'; error: unknown; archive: boolean }
  | { type: 'violations'; violations: ImportViolation[]; total?: number }
  | { type: 'key'; key: MessageKey }

/** The lines of a failure in the current language. */
export function describeFailure(reason: FailureReason): string[] {
  switch (reason.type) {
    case 'error': {
      const lines = describeFileError(reason.error, { archive: reason.archive })
      // an archive stops at a name conflict, but the panels imported before it stay
      return reason.archive && reason.error instanceof ApiError && reason.error.status === 409
        ? [...lines, t('panels.file.archiveInterrupted')]
        : lines
    }
    case 'violations':
      return capLines(
        reason.violations.map((v) => {
          const text = fileViolationText(v, false)
          return v.propertyPath === '' ? text : `${v.propertyPath}: ${text}`
        }),
        reason.total,
      )
    case 'key':
      return [t(reason.key)]
  }
}

/** One line of the aggregated import result. */
export type ImportEntry =
  | { file: string; status: 'imported'; panelId: string; name: string; shortCircuits: number }
  | { file: string; status: 'failed'; reason: FailureReason }

/**
 * Imports the selected files one after another: a `.json` through the single import, a `.zip`
 * through the bulk import. Never throws; every failure becomes a `failed` entry. After the first
 * 429 the remaining files are not sent but marked failed with the same retry message.
 */
export async function importFiles(
  files: File[],
  locale: string,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportEntry[]> {
  const entries: ImportEntry[] = []
  let rateLimited: ApiError | null = null
  for (const [index, file] of files.entries()) {
    const lower = file.name.toLowerCase()
    const archive = lower.endsWith('.zip')
    try {
      if (rateLimited !== null) {
        entries.push({
          file: file.name,
          status: 'failed',
          reason: { type: 'error', error: rateLimited, archive },
        })
      } else if (lower.endsWith('.json')) {
        const panel = await panelsApi.importFile(file, locale)
        entries.push({
          file: file.name,
          status: 'imported',
          panelId: panel.id,
          name: panel.name,
          shortCircuits: panel.shortCircuits.length,
        })
      } else if (archive) {
        const result = await panelsApi.importArchive(file, locale)
        for (const item of result.results) {
          const label = item.file === '' ? file.name : `${file.name} / ${item.file}`
          if (item.status === 'imported') {
            entries.push({
              file: label,
              status: 'imported',
              panelId: item.panel.id,
              name: item.panel.name,
              shortCircuits: item.panel.shortCircuitCount,
            })
          } else {
            entries.push({
              file: label,
              status: 'failed',
              reason:
                item.status === 'failed'
                  ? { type: 'violations', violations: item.violations, total: item.violationCount }
                  : { type: 'key', key: 'errors.api.default' },
            })
          }
        }
      } else {
        entries.push({
          file: file.name,
          status: 'failed',
          reason: { type: 'key', key: 'panels.file.unsupportedName' },
        })
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) rateLimited = e
      entries.push({
        file: file.name,
        status: 'failed',
        reason: { type: 'error', error: e, archive },
      })
    }
    onProgress?.(index + 1, files.length)
  }
  return entries
}

interface Message {
  key: MessageKey
  params?: TranslateParams
}

/**
 * Export of a panel's saved version from a list: busy flags, success notices and error lines.
 * Messages are stored as keys / raw errors and translated in computeds, so they follow the
 * language switcher.
 */
export function usePanelFileExport() {
  const busyId = ref<string | null>(null)
  const exportingAll = ref(false)
  const noticeMessage = ref<Message | null>(null)
  const skipped = ref(0)
  const failure = ref<{ headline: MessageKey; error: unknown; trashed: boolean } | null>(null)

  const notice = computed(() =>
    noticeMessage.value ? t(noticeMessage.value.key, noticeMessage.value.params) : '',
  )
  const skippedNotice = computed(() =>
    skipped.value > 0 ? t('panels.file.skipped', { n: skipped.value }) : '',
  )
  const errors = computed(() =>
    failure.value
      ? [
          t(failure.value.headline),
          ...describeFileError(failure.value.error, { trashed: failure.value.trashed }),
        ]
      : [],
  )

  /** Drops every export notice and error (an import is starting). */
  function clear() {
    noticeMessage.value = null
    skipped.value = 0
    failure.value = null
  }

  async function exportPanel(id: string, name: string, trashed = false) {
    if (busyId.value !== null || exportingAll.value) return
    busyId.value = id
    clear()
    try {
      noticeMessage.value = {
        key: 'panels.file.exported',
        params: { name: await downloadPanelFile(id, name) },
      }
    } catch (e) {
      failure.value = { headline: 'panels.file.exportFailed', error: e, trashed }
    } finally {
      busyId.value = null
    }
  }

  /** Downloads every active panel as one archive. */
  async function exportAll() {
    if (busyId.value !== null || exportingAll.value) return
    exportingAll.value = true
    clear()
    try {
      const archive = await panelsApi.exportAll()
      saveBlob(archive)
      noticeMessage.value = { key: 'panels.file.exportedAll', params: { name: archive.filename } }
      skipped.value = archive.skipped
    } catch (e) {
      failure.value = { headline: 'panels.file.exportAllFailed', error: e, trashed: false }
    } finally {
      exportingAll.value = false
    }
  }

  return { busyId, notice, errors, exportingAll, skippedNotice, exportPanel, exportAll, clear }
}
