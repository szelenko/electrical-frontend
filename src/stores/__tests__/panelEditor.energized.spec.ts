import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { panelsApi, type Panel } from '@/api/panels'
import { toggleElement } from '@/domain/commands'
import type { PanelContent } from '@/domain/panelContent'
import {
  block,
  content,
  cw,
  element,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
  term,
} from '@/domain/__tests__/helpers'
import { useAuthStore } from '../auth'
import { usePanelEditorStore } from '../panelEditor'

// W30 cable -> breaker input; W31 breaker output -> block (live only while the breaker is on)
const world: PanelContent = content({
  inputCables: [inputCable(1, [2])],
  rails: [rail(10, 24, 150, [element(20, 0, 2, 1, { on: true })], [block(40, 12, 1, 2)])],
  wires: [
    panelWire(30, cw(id(2)), pole(id(20), 0, 'input')),
    panelWire(31, pole(id(20), 0, 'output'), term(id(40), 0)),
  ],
})

const panel = (c: PanelContent): Panel => ({
  id: 'p1',
  name: 'Щит 1',
  version: 1,
  createdAt: '2026-01-01T10:00:00+00:00',
  updatedAt: '2026-01-01T10:00:00+00:00',
  deletedAt: null,
  content: c,
  shortCircuits: [],
})

let store: ReturnType<typeof usePanelEditorStore>

beforeEach(() => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  store = usePanelEditorStore()
  vi.spyOn(panelsApi, 'get').mockResolvedValue(panel(world))
})

describe('energizedWires', () => {
  it('is empty before a panel is loaded', () => {
    expect(store.content).toBeNull()
    expect(store.energizedWires.size).toBe(0)
  })

  it('lists the wires connected to an input cable after load', async () => {
    await store.load('p1')
    expect([...store.energizedWires].sort()).toEqual([id(30), id(31)].sort())
  })

  it('drops the wire behind a breaker when it is toggled off and restores it on undo', async () => {
    await store.load('p1')
    store.apply(toggleElement(id(20)), 'editor.history.toggle')
    expect([...store.energizedWires]).toEqual([id(30)])
    store.undo()
    expect(store.energizedWires.has(id(31))).toBe(true)
  })

  it('toggling the breaker off and on again energises both wires', async () => {
    await store.load('p1')
    store.apply(toggleElement(id(20)), 'editor.history.toggle')
    store.apply(toggleElement(id(20)), 'editor.history.toggle')
    expect(store.energizedWires.size).toBe(2)
  })
})
