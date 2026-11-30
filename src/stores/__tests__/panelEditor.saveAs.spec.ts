import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { panelsApi, type Panel } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { updateInputCable } from '@/domain/commands'
import type { PanelContent } from '@/domain/panelContent'
import { buildWorld, id } from '@/domain/__tests__/helpers'
import { useAuthStore } from '../auth'
import { usePanelEditorStore } from '../panelEditor'

const world = buildWorld()
const panelOf = (c: PanelContent, over: Partial<Panel> = {}): Panel => ({
  id: 'p1',
  name: 'Щит 1',
  version: 3,
  createdAt: '2026-01-01T10:00:00+00:00',
  updatedAt: '2026-01-02T10:00:00+00:00',
  deletedAt: null,
  content: c,
  shortCircuits: [],
  ...over,
})
const deferred = <T>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
const violation422 = (paths: Record<string, string>) =>
  new ApiError({
    status: 422,
    type: 'validation',
    message: 'invalid',
    violations: Object.fromEntries(Object.entries(paths).map(([k, v]) => [k, [v]])),
  })

let store: ReturnType<typeof usePanelEditorStore>
let get: MockInstance<typeof panelsApi.get>
let copy: MockInstance<typeof panelsApi.copy>
const edit = () =>
  store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')

beforeEach(async () => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  store = usePanelEditorStore()
  get = vi.spyOn(panelsApi, 'get').mockResolvedValue(panelOf(world))
  copy = vi
    .spyOn(panelsApi, 'copy')
    .mockImplementation(async (_i, name, c) => panelOf(c, { id: 'n1', name, version: 1 }))
  await store.load('p1')
})

describe('validateOpenContent', () => {
  it('is true for valid content and shows nothing', () => {
    expect(store.validateOpenContent()).toBe(true)
    expect(store.saveError).toBeNull()
  })

  it('is false with nothing loaded', () => {
    store.clear()
    expect(store.validateOpenContent()).toBe(false)
  })

  it('invalid content: false, violations shown like a failed save, the item selected, no request', async () => {
    const bad = structuredClone(world)
    bad.inputCables[0]!.voltage = 0
    get.mockResolvedValue(panelOf(bad))
    await store.load('p1')
    expect(store.validateOpenContent()).toBe(false)
    expect(store.saveError?.kind).toBe('validation')
    expect(store.selection).toEqual({ kind: 'inputCable', id: id(1) })
    expect(copy).not.toHaveBeenCalled()
  })
})

describe('saveAs: success', () => {
  it('sends the CURRENT content (unsaved edits included) as a new panel and leaves the session alone', async () => {
    edit()
    const sent = store.content
    const result = await store.saveAs('Копія')
    expect(result.status).toBe('created')
    expect(result.status === 'created' && result.panel.id).toBe('n1')
    expect(copy).toHaveBeenCalledWith('p1', 'Копія', sent)
    expect(store.panelId).toBe('p1')
    expect(store.dirty).toBe(true) // the source keeps its draft
    expect(store.baseVersion).toBe(3)
    expect(store.saving).toBe(false)
    expect(store.saveError).toBeNull()
  })

  it('works for a clean panel too', async () => {
    expect((await store.saveAs('Копія')).status).toBe('created')
  })

  it('returns the short circuits of the copy', async () => {
    const group = { sources: [id(2), id(3)], wireIds: [id(30)], terminals: [] }
    copy.mockResolvedValueOnce(panelOf(world, { id: 'n1', shortCircuits: [group] }))
    const result = await store.saveAs('Копія')
    expect(result.status === 'created' && result.panel.shortCircuits).toEqual([group])
  })

  it('is one request at a time: saving is true while it runs', async () => {
    const d = deferred<Panel>()
    copy.mockReturnValueOnce(d.promise)
    const first = store.saveAs('A')
    expect(store.saving).toBe(true)
    expect((await store.saveAs('B')).status).toBe('failed')
    expect(copy).toHaveBeenCalledTimes(1)
    d.resolve(panelOf(world, { id: 'n1' }))
    await first
    expect(store.saving).toBe(false)
  })
})

describe('saveAs: errors', () => {
  it('invalid content is rejected locally: failed, violations shown, no request', async () => {
    const bad = structuredClone(world)
    bad.inputCables[0]!.voltage = 0
    get.mockResolvedValue(panelOf(bad))
    await store.load('p1')
    expect((await store.saveAs('Копія')).status).toBe('failed')
    expect(copy).not.toHaveBeenCalled()
    expect(store.saveError?.kind).toBe('validation')
  })

  it('a trashed (read-only) panel cannot be copied', async () => {
    get.mockResolvedValue(panelOf(world, { deletedAt: '2026-02-01T00:00:00+00:00' }))
    await store.load('p1')
    expect((await store.saveAs('Копія')).status).toBe('failed')
    expect(copy).not.toHaveBeenCalled()
  })

  it('nothing loaded: failed without a request', async () => {
    store.clear()
    expect((await store.saveAs('Копія')).status).toBe('failed')
    expect(copy).not.toHaveBeenCalled()
  })

  it('a 409 name conflict is thrown (the dialog shows it) and the editor shows no error', async () => {
    copy.mockRejectedValueOnce(
      new ApiError({ status: 409, type: 'panel_name_conflict', message: 'x' }),
    )
    await expect(store.saveAs('Дубль')).rejects.toMatchObject({ status: 409 })
    expect(store.saveError).toBeNull()
    expect(store.saving).toBe(false)
  })

  it('a 422 on the name only is thrown to the dialog, not shown in the editor', async () => {
    copy.mockRejectedValueOnce(violation422({ name: 'The name must not be blank.' }))
    await expect(store.saveAs(' ')).rejects.toMatchObject({ status: 422 })
    expect(store.saveError).toBeNull()
  })

  it('a 422 on the content is shown in the editor and resolves to failed', async () => {
    edit()
    copy.mockRejectedValueOnce(
      violation422({ 'content.inputCables[0].voltage': 'Must be greater than 0.' }),
    )
    expect((await store.saveAs('Копія')).status).toBe('failed')
    expect(store.saveError?.kind).toBe('validation')
    expect(store.selection).toEqual({ kind: 'inputCable', id: id(1) })
    expect(store.saving).toBe(false)
  })

  it('a 422 on name AND content goes to the editor', async () => {
    copy.mockRejectedValueOnce(
      violation422({ name: 'blank', 'content.inputCables[0].voltage': 'Must be greater than 0.' }),
    )
    expect((await store.saveAs('')).status).toBe('failed')
    expect(store.saveError?.kind).toBe('validation')
  })

  it.each([
    ['network', 0],
    ['server error', 500],
    ['not found', 404],
    ['rate limit', 429],
  ])('a %s failure is thrown and releases the saving flag', async (_n, status) => {
    copy.mockRejectedValueOnce(new ApiError({ status, type: 'unknown', message: 'x' }))
    await expect(store.saveAs('Копія')).rejects.toMatchObject({ status })
    expect(store.saving).toBe(false)
  })

  it('a response arriving after the session was cleared is ignored (failed, no panel)', async () => {
    const d = deferred<Panel>()
    copy.mockReturnValueOnce(d.promise)
    const pending = store.saveAs('Копія')
    store.clear()
    d.resolve(panelOf(world, { id: 'n1' }))
    expect((await pending).status).toBe('failed')
  })

  it('an error arriving after the session was cleared is swallowed', async () => {
    const d = deferred<Panel>()
    copy.mockReturnValueOnce(d.promise)
    const pending = store.saveAs('Копія')
    store.clear()
    d.reject(new ApiError({ status: 500, type: 'unknown', message: 'x' }))
    expect((await pending).status).toBe('failed')
  })
})
