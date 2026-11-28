import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { panelsApi, type Panel } from '@/api/panels'
import { updateInputCable } from '@/domain/commands'
import { addAuto, buildWorld, content, cw, id, inputCable } from '@/domain/__tests__/helpers'
import type { PanelContent, ShortCircuit } from '@/domain/panelContent'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { useAuthStore } from '../auth'
import { usePanelEditorStore } from '../panelEditor'

const world = buildWorld()

/** Two input wires joined directly: a local short circuit. */
const shorted: PanelContent = (() => {
  const c = content({ inputCables: [inputCable(1, [2, 3])] })
  const outcome = addAuto(30, cw(id(2)), cw(id(3)))(c)
  if (!outcome.ok) throw new Error('setup')
  return outcome.content
})()

const serverGroup: ShortCircuit = { sources: [id(2), id(3)], wireIds: [id(30)], terminals: [] }

function panelOf(c: PanelContent, over: Partial<Panel> = {}): Panel {
  return {
    id: 'p1',
    name: 'Щит 1',
    version: 3,
    createdAt: '2026-01-01T10:00:00+00:00',
    updatedAt: '2026-01-02T10:00:00+00:00',
    deletedAt: null,
    content: c,
    shortCircuits: [],
    ...over,
  }
}

let store: ReturnType<typeof usePanelEditorStore>

beforeEach(() => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  store = usePanelEditorStore()
  vi.spyOn(panelsApi, 'get').mockResolvedValue(panelOf(world))
  vi.spyOn(panelsApi, 'saveContent').mockImplementation(async (_id, version, c) =>
    panelOf(c, { version: version + 1, shortCircuits: checkShortCircuits(c) }),
  )
})

describe('savedShortCircuits', () => {
  it('is empty before a panel is loaded', () => {
    expect(store.savedShortCircuits).toEqual([])
  })

  it('is the server list of the saved version', async () => {
    vi.mocked(panelsApi.get).mockResolvedValue(panelOf(shorted, { shortCircuits: [serverGroup] }))
    await store.load('p1')
    expect(store.savedShortCircuits).toEqual([serverGroup])
  })

  it('trusts an empty server list over the local check (the backend is authoritative)', async () => {
    vi.mocked(panelsApi.get).mockResolvedValue(panelOf(shorted, { shortCircuits: [] }))
    await store.load('p1')
    expect(checkShortCircuits(shorted)).toHaveLength(1)
    expect(store.savedShortCircuits).toEqual([])
  })

  it('does not follow unsaved edits: the local list changes, the saved one stays', async () => {
    await store.load('p1')
    expect(store.savedShortCircuits).toEqual([])
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    expect(store.dirty).toBe(true)
    expect(store.savedShortCircuits).toEqual([])
    expect(store.content).not.toBe(store.savedContent)
  })

  it('takes the server list returned by a save', async () => {
    vi.mocked(panelsApi.get).mockResolvedValue(panelOf(shorted, { shortCircuits: [] }))
    await store.load('p1')
    vi.mocked(panelsApi.saveContent).mockImplementation(async (_id, version, c) =>
      panelOf(c, { version: version + 1, shortCircuits: [serverGroup] }),
    )
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    expect(await store.save()).toBe('saved')
    expect(store.savedShortCircuits).toEqual([serverGroup])
  })

  it('goes back to empty after clear()', async () => {
    vi.mocked(panelsApi.get).mockResolvedValue(panelOf(shorted, { shortCircuits: [serverGroup] }))
    await store.load('p1')
    store.clear()
    expect(store.savedShortCircuits).toEqual([])
  })
})

describe('markConflict', () => {
  it('starts the conflict flow with the current version and blocks saving', async () => {
    await store.load('p1')
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    expect(store.canSave).toBe(true)
    expect(store.conflict).toBe(false)
    store.markConflict(8)
    expect(store.conflict).toBe(true)
    expect(store.saveError).toEqual({ kind: 'conflict', currentVersion: 8 })
    expect(store.canSave).toBe(false)
  })

  it('accepts an unknown current version (null)', async () => {
    await store.load('p1')
    store.markConflict(null)
    expect(store.conflict).toBe(true)
  })

  it('keeps the local edits (nothing is discarded silently)', async () => {
    await store.load('p1')
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    const edited = store.content
    store.markConflict(8)
    expect(store.content).toBe(edited)
    expect(store.dirty).toBe(true)
  })

  it('is cleared by reloading the panel (discarding local changes)', async () => {
    await store.load('p1')
    store.markConflict(8)
    await store.load('p1')
    expect(store.conflict).toBe(false)
  })

  it('does not call the server by itself', async () => {
    await store.load('p1')
    const saves = vi.mocked(panelsApi.saveContent).mock.calls.length
    store.markConflict(5)
    expect(panelsApi.saveContent).toHaveBeenCalledTimes(saves)
  })
})
