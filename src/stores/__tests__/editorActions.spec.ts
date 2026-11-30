import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useEditorActionsStore, type EditorActions } from '../editorActions'

const make = (): EditorActions => ({
  save: vi.fn(async () => {}),
  saveAs: vi.fn(async () => {}),
  confirmLeave: vi.fn(async () => true),
  cancelLeave: vi.fn(),
})

let store: ReturnType<typeof useEditorActionsStore>
beforeEach(() => {
  setActivePinia(createPinia())
  store = useEditorActionsStore()
})

describe('editor actions bridge', () => {
  it('has no actions until an editor registers', () => {
    expect(store.actions).toBeNull()
  })

  it('exposes the registered actions', () => {
    const a = make()
    store.register(a)
    expect(store.actions).toBe(a)
  })

  it('unregister drops the current registration', () => {
    const a = make()
    store.register(a)
    store.unregister(a)
    expect(store.actions).toBeNull()
  })

  it('a stale unregister does not drop a newer registration (a reused view re-registers first)', () => {
    const a = make()
    const b = make()
    store.register(a)
    store.register(b)
    store.unregister(a)
    expect(store.actions).toBe(b)
  })

  it('unregistering something never registered is harmless', () => {
    store.unregister(make())
    expect(store.actions).toBeNull()
  })
})
