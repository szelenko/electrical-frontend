import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { removeElement, updateInputCable } from '@/domain/commands'
import { content, element, id, inputCable, rail } from '@/domain/__tests__/helpers'
import { flushPromises } from '@vue/test-utils'
import { addCard, mountEditor, openAddDialog, stubLayout } from './harness'
import { t } from '@/i18n'

const base = content({
  inputCables: [inputCable(1, [2, 3])],
  rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])],
})

beforeEach(() => stubLayout())
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function key(init: KeyboardEventInit, target: EventTarget = window) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

describe('Backspace while drawing a wire', () => {
  const drawing = (bends: { x: number; y: number }[]) => ({
    start: { kind: 'cableWire' as const, cableWireId: id(2) },
    bends,
    colour: 'brown' as const,
  })

  it('removes the last bend and prevents the browser default', async () => {
    const { ctx } = await mountEditor(base)
    ctx.drawing.value = drawing([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ])
    expect(key({ key: 'Backspace' }).defaultPrevented).toBe(true)
    expect(ctx.drawing.value?.bends).toEqual([{ x: 1, y: 2 }])
  })

  it('keeps the drawing when no bends are left', async () => {
    const { ctx } = await mountEditor(base)
    ctx.drawing.value = drawing([])
    key({ key: 'Backspace' })
    expect(ctx.drawing.value?.bends).toEqual([])
  })

  it('takes priority over deleting the selected item', async () => {
    const { ctx, store } = await mountEditor(base)
    store.select({ kind: 'element', id: id(20) })
    ctx.drawing.value = drawing([{ x: 1, y: 2 }])
    key({ key: 'Backspace' })
    expect(store.content?.rails[0]?.elements).toHaveLength(1)
    expect(ctx.drawing.value?.bends).toEqual([])
  })

  it('is ignored in a text field', async () => {
    const { ctx } = await mountEditor(base)
    ctx.drawing.value = drawing([{ x: 1, y: 2 }])
    const input = document.createElement('input')
    document.body.append(input)
    expect(key({ key: 'Backspace' }, input).defaultPrevented).toBe(false)
    expect(ctx.drawing.value?.bends).toHaveLength(1)
  })

  it('without drawing it deletes the selected item like Delete', async () => {
    const { store } = await mountEditor(base)
    store.select({ kind: 'element', id: id(20) })
    key({ key: 'Backspace' })
    expect(store.content?.rails[0]?.elements).toHaveLength(0)
  })
})

describe('editor keyboard shortcuts', () => {
  it('Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo (and prevent the browser default)', async () => {
    const { store } = await mountEditor(base)
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.addRail')
    const edited = store.content
    expect(key({ key: 'z', ctrlKey: true }).defaultPrevented).toBe(true)
    expect(store.content).toBe(store.savedContent)
    expect(key({ key: 'Z', ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true)
    expect(store.content).toBe(edited)
    key({ key: 'z', ctrlKey: true })
    expect(store.canRedo).toBe(true)
    key({ key: 'y', ctrlKey: true })
    expect(store.content).toBe(edited)
  })

  describe('on a non-Latin or remapped layout', () => {
    async function edited() {
      const m = await mountEditor(base)
      m.store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.addRail')
      return m.store
    }

    it('Ctrl+Z undoes on a Cyrillic layout (key "я", physical KeyZ)', async () => {
      const store = await edited()
      expect(key({ key: 'я', code: 'KeyZ', ctrlKey: true }).defaultPrevented).toBe(true)
      expect(store.dirty).toBe(false)
    })

    it('Ctrl+Shift+Z and Ctrl+Y redo on a Cyrillic layout (Y is "н")', async () => {
      const store = await edited()
      key({ key: 'я', code: 'KeyZ', ctrlKey: true })
      key({ key: 'Я', code: 'KeyZ', ctrlKey: true, shiftKey: true })
      expect(store.dirty).toBe(true)
      key({ key: 'я', code: 'KeyZ', ctrlKey: true })
      key({ key: 'н', code: 'KeyY', ctrlKey: true })
      expect(store.dirty).toBe(true)
    })

    it('follows the printed Latin letter on AZERTY (Z is on the physical KeyW)', async () => {
      const store = await edited()
      key({ key: 'z', code: 'KeyW', ctrlKey: true })
      expect(store.dirty).toBe(false)
    })

    it('does not undo for another physical key printing a different letter', async () => {
      const store = await edited()
      key({ key: 'x', code: 'KeyX', ctrlKey: true })
      key({ key: 'ч', code: 'KeyX', ctrlKey: true })
      expect(store.dirty).toBe(true)
    })

    it('still ignores the shortcut in a text field on a Cyrillic layout', async () => {
      const store = await edited()
      const field = document.createElement('input')
      document.body.append(field)
      expect(key({ key: 'я', code: 'KeyZ', ctrlKey: true }, field).defaultPrevented).toBe(false)
      expect(store.dirty).toBe(true)
    })
  })

  it('Cmd (meta) works like Ctrl', async () => {
    const { store } = await mountEditor(base)
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.addRail')
    key({ key: 'z', metaKey: true })
    expect(store.dirty).toBe(false)
    key({ key: 'z', metaKey: true, shiftKey: true })
    expect(store.dirty).toBe(true)
  })

  it('a plain Z without a modifier does nothing', async () => {
    const { store } = await mountEditor(base)
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.addRail')
    key({ key: 'z' })
    expect(store.dirty).toBe(true)
  })

  it('Ctrl+Z with nothing to undo is harmless', async () => {
    const { store } = await mountEditor(base)
    key({ key: 'z', ctrlKey: true })
    expect(store.dirty).toBe(false)
  })

  it.each([
    ['input', () => document.createElement('input')],
    ['textarea', () => document.createElement('textarea')],
    ['select', () => document.createElement('select')],
  ])('ignores the shortcuts while focus is in a %s', async (_n, make) => {
    const { store } = await mountEditor(base)
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.addRail')
    const field = make()
    document.body.append(field)
    const undo = key({ key: 'z', ctrlKey: true }, field)
    expect(undo.defaultPrevented).toBe(false) // the browser's own text undo stays available
    expect(store.dirty).toBe(true)
    key({ key: 'Delete' }, field)
    expect(store.content?.rails[0]?.elements).toHaveLength(1)
  })

  it('ignores redo in a text field too', async () => {
    const { store } = await mountEditor(base)
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.addRail')
    store.undo()
    const input = document.createElement('input')
    document.body.append(input)
    key({ key: 'y', ctrlKey: true }, input)
    key({ key: 'z', ctrlKey: true, shiftKey: true }, input)
    expect(store.canRedo).toBe(true)
  })

  it('Delete removes the selected item; Backspace too', async () => {
    const { store } = await mountEditor(base)
    store.select({ kind: 'element', id: id(20) })
    key({ key: 'Delete' })
    expect(store.content?.rails[0]?.elements).toHaveLength(0)
    expect(store.undoLabel && t(store.undoLabel)).toBe('Видалити апарат')
  })

  it('Delete without a selection does nothing', async () => {
    const { store } = await mountEditor(base)
    key({ key: 'Delete' })
    expect(store.dirty).toBe(false)
  })

  it('Delete does nothing on a read-only panel', async () => {
    const { store } = await mountEditor(base, { panel: { deletedAt: '2026-02-01T00:00:00+00:00' } })
    store.select({ kind: 'element', id: id(20) })
    key({ key: 'Delete' })
    expect(store.content?.rails[0]?.elements).toHaveLength(1)
  })

  it('Escape cancels wire drawing, even from a text field', async () => {
    const { ctx } = await mountEditor(base)
    ctx.drawing.value = {
      start: { kind: 'cableWire', cableWireId: id(2) },
      bends: [],
      colour: 'brown',
    }
    const input = document.createElement('input')
    document.body.append(input)
    key({ key: 'Escape' }, input)
    expect(ctx.drawing.value).toBeNull()
  })

  it('undo through the shortcut also cancels a pending wire', async () => {
    const { store, ctx } = await mountEditor(base)
    store.apply(removeElement(id(20)), 'editor.history.addRail')
    ctx.drawing.value = {
      start: { kind: 'cableWire', cableWireId: id(2) },
      bends: [],
      colour: 'brown',
    }
    key({ key: 'z', ctrlKey: true })
    expect(ctx.drawing.value).toBeNull()
  })

  it('stops listening after the editor is unmounted', async () => {
    const { store, wrapper } = await mountEditor(base)
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.addRail')
    wrapper.unmount()
    await nextTick()
    key({ key: 'z', ctrlKey: true })
    expect(store.dirty).toBe(true)
  })
})

describe('shortcuts while an overlay is open', () => {
  const fakeOverlay = (classes: string) => {
    const el = document.createElement('div')
    el.className = classes
    document.body.append(el)
    return el
  }

  it('Delete and Ctrl+Z are ignored while the add-element dialog is open, and work once it is closed', async () => {
    const { store } = await mountEditor(base, { header: true })
    store.select({ kind: 'element', id: id(20) })
    await openAddDialog()
    key({ key: 'Delete' })
    key({ key: 'Backspace' })
    expect(store.content?.rails[0]?.elements).toHaveLength(1)
    key({ key: 'Delete' }, addCard('breaker')!)
    expect(store.content?.rails[0]?.elements).toHaveLength(1)
    document.body.querySelector<HTMLElement>('[aria-label="Закрити"]')!.click()
    await flushPromises()
    key({ key: 'Delete' })
    expect(store.content?.rails[0]?.elements).toHaveLength(0)
    key({ key: 'z', ctrlKey: true })
    expect(store.content?.rails[0]?.elements).toHaveLength(1)
  })

  it('undo is ignored while a menu or dialog overlay is active', async () => {
    const { store } = await mountEditor(base)
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    const overlay = fakeOverlay('v-overlay v-overlay--active')
    key({ key: 'z', ctrlKey: true })
    expect(store.canUndo).toBe(true)
    overlay.remove()
    key({ key: 'z', ctrlKey: true })
    expect(store.canUndo).toBe(false)
  })

  it('Escape does not cancel a wire drawing while an overlay is open', async () => {
    const { ctx } = await mountEditor(base)
    ctx.drawing.value = {
      start: { kind: 'cableWire', cableWireId: id(2) },
      bends: [],
      colour: 'brown',
    }
    const overlay = fakeOverlay('v-overlay v-overlay--active')
    key({ key: 'Escape' })
    expect(ctx.drawing.value).not.toBeNull()
    overlay.remove()
    key({ key: 'Escape' })
    expect(ctx.drawing.value).toBeNull()
  })

  it.each(['v-overlay v-overlay--active v-tooltip', 'v-overlay v-overlay--active v-snackbar'])(
    'a tooltip or snackbar (%s) does not block the shortcuts',
    async (classes) => {
      const { store } = await mountEditor(base)
      store.select({ kind: 'element', id: id(20) })
      fakeOverlay(classes)
      key({ key: 'Delete' })
      expect(store.content?.rails[0]?.elements).toHaveLength(0)
    },
  )

  it('a closed overlay (no active class) does not block the shortcuts', async () => {
    const { store } = await mountEditor(base)
    store.select({ kind: 'element', id: id(20) })
    fakeOverlay('v-overlay')
    key({ key: 'Delete' })
    expect(store.content?.rails[0]?.elements).toHaveLength(0)
  })
})
