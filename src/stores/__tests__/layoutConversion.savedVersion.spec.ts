/** `savedLayoutVersion` of the editor store: the stored layout version next to the converted content. */
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { panelsApi, type Panel } from '@/api/panels'
import { updateInputCable } from '@/domain/commands'
import { computeLayoutV1 } from '@/domain/geometryV1'
import type { Pt } from '@/domain/geometry'
import type { PanelContent } from '@/domain/panelContent'
import { autoRouteFor } from '@/domain/routes'
import {
  content,
  cw,
  element,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
} from '@/domain/__tests__/helpers'
import { useAuthStore } from '../auth'
import { usePanelEditorStore } from '../panelEditor'

function v1Panel(withWire: boolean): PanelContent {
  const base = content({
    layoutVersion: 1,
    inputCables: [inputCable(1, [2, 3])],
    rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])],
  })
  if (!withWire) return base
  const start = cw(id(2))
  const end = pole(id(20), 0, 'input')
  const bends = autoRouteFor(computeLayoutV1(base), { start, end }) as Pt[]
  return { ...base, wires: [panelWire(30, start, end, bends)] }
}
const v2Panel = (): PanelContent => ({ ...v1Panel(false), layoutVersion: 2 })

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

let store: ReturnType<typeof usePanelEditorStore>
let get: MockInstance<typeof panelsApi.get>
const edit = () =>
  store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')

beforeEach(() => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  store = usePanelEditorStore()
  get = vi.spyOn(panelsApi, 'get')
  vi.spyOn(panelsApi, 'saveContent').mockImplementation(async (_id, version, c) =>
    panelOf(c, { version: version + 1 }),
  )
})

describe('savedLayoutVersion on open', () => {
  it('a stored v1 panel without a re-routed wire is dirty and can be saved, with no notice', async () => {
    get.mockResolvedValue(panelOf(v1Panel(false)))
    await store.load('p1')
    expect(store.savedLayoutVersion).toBe(1)
    expect(store.content?.layoutVersion).toBe(2)
    expect(store.dirty).toBe(true)
    expect(store.canSave).toBe(true)
    expect(store.convertedWires).toBe(0)
  })

  it('a stored v1 panel with a re-routed wire is dirty and shows the notice', async () => {
    get.mockResolvedValue(panelOf(v1Panel(true)))
    await store.load('p1')
    expect(store.savedLayoutVersion).toBe(1)
    expect(store.dirty).toBe(true)
    expect(store.convertedWires).toBe(1)
  })

  it('a stored v2 panel is clean with savedLayoutVersion 2', async () => {
    get.mockResolvedValue(panelOf(v2Panel()))
    await store.load('p1')
    expect(store.savedLayoutVersion).toBe(2)
    expect(store.dirty).toBe(false)
    expect(store.canSave).toBe(false)
  })

  it.each([true, false])(
    'a trashed v1 panel (re-routed wire: %s) is not dirty and cannot be saved',
    async (withWire) => {
      get.mockResolvedValue(panelOf(v1Panel(withWire), { deletedAt: '2026-02-01T00:00:00+00:00' }))
      await store.load('p1')
      expect(store.savedLayoutVersion).toBe(1) // still reported: the PDF dialog needs it
      expect(store.dirty).toBe(false)
      expect(store.canSave).toBe(false)
      expect(store.convertedWires).toBe(0)
    },
  )

  it('clear() resets it to 0, so a closed panel is never "outdated"', async () => {
    get.mockResolvedValue(panelOf(v1Panel(false)))
    await store.load('p1')
    store.clear()
    expect(store.savedLayoutVersion).toBe(0)
    expect(store.dirty).toBe(false)
  })
})

describe('savedLayoutVersion after save', () => {
  it.each([true, false])(
    'is 2 and the panel is not dirty (re-routed wire: %s)',
    async (withWire) => {
      get.mockResolvedValue(panelOf(v1Panel(withWire)))
      await store.load('p1')
      expect(await store.save()).toBe('saved')
      expect(store.savedLayoutVersion).toBe(2)
      expect(store.dirty).toBe(false)
      expect(store.canSave).toBe(false)
      expect(store.convertedWires).toBe(0)
    },
  )

  it('stays 1 and the panel stays dirty when the save fails', async () => {
    get.mockResolvedValue(panelOf(v1Panel(false)))
    await store.load('p1')
    vi.mocked(panelsApi.saveContent).mockRejectedValueOnce(new Error('offline'))
    expect(await store.save()).toBe('failed')
    expect(store.savedLayoutVersion).toBe(1)
    expect(store.dirty).toBe(true)
  })

  it('a later edit makes it dirty again, and undoing it returns to clean', async () => {
    get.mockResolvedValue(panelOf(v1Panel(false)))
    await store.load('p1')
    await store.save()
    edit()
    expect(store.dirty).toBe(true)
    store.undo()
    expect(store.dirty).toBe(false)
  })
})

describe('reloadDiscard', () => {
  it('re-adopts the stored version of the server state, dropping local changes', async () => {
    get.mockResolvedValueOnce(panelOf(v2Panel()))
    await store.load('p1')
    expect(store.savedLayoutVersion).toBe(2)
    edit()
    get.mockResolvedValueOnce(panelOf(v1Panel(false), { version: 5 }))
    expect(await store.reloadDiscard()).toBe('loaded')
    expect(store.savedLayoutVersion).toBe(1)
    expect(store.dirty).toBe(true)
    expect(store.baseVersion).toBe(5)
    expect(store.canUndo).toBe(false)
  })

  it('goes back to 2 when the server state is v2 after a stored v1', async () => {
    get.mockResolvedValueOnce(panelOf(v1Panel(false)))
    await store.load('p1')
    get.mockResolvedValueOnce(panelOf(v2Panel(), { version: 6 }))
    await store.reloadDiscard()
    expect(store.savedLayoutVersion).toBe(2)
    expect(store.dirty).toBe(false)
  })
})

describe('undo never goes below the converted state', () => {
  it('undo past the first edit stops at the converted content (v2), not the stored v1 one', async () => {
    const stored = v1Panel(true)
    get.mockResolvedValue(panelOf(stored))
    await store.load('p1')
    const converted = store.content
    edit()
    store.apply(updateInputCable(id(1), { voltage: 110 }), 'editor.history.changeVoltage')
    expect(store.undo()).not.toBeNull()
    expect(store.undo()).not.toBeNull()
    // further undo steps do nothing
    expect(store.undo()).toBeNull()
    expect(store.undo()).toBeNull()
    expect(store.canUndo).toBe(false)
    expect(store.content).toBe(converted)
    expect(store.content?.layoutVersion).toBe(2)
    expect(store.content?.wires[0]?.bends).not.toEqual(stored.wires[0]?.bends)
    expect(store.dirty).toBe(true)
    expect(store.savedLayoutVersion).toBe(1)
  })

  it('redo returns to the edits and undo again to the converted state', async () => {
    get.mockResolvedValue(panelOf(v1Panel(true)))
    await store.load('p1')
    const converted = store.content
    edit()
    const edited = store.content
    store.undo()
    store.redo()
    expect(store.content).toBe(edited)
    store.undo()
    expect(store.content).toBe(converted)
    expect(store.canUndo).toBe(false)
  })
})
