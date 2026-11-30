import { onBeforeUnmount, onMounted } from 'vue'
import { isLetterKey } from '@/keyMatch'
import type { EditorContext } from './useEditor'

function inTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable
}

/** A dialog, menu or select list is open: the keys belong to it, not to the canvas behind. */
function overlayOpen(): boolean {
  return document.querySelector('.v-overlay--active:not(.v-tooltip):not(.v-snackbar)') !== null
}

/** Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, Delete and Esc; ignored while focus is in a form field or an overlay is open. */
export function useEditorShortcuts(ctx: EditorContext) {
  function onKeydown(e: KeyboardEvent) {
    if (overlayOpen()) return
    if (e.key === 'Escape') {
      if (ctx.drawing.value) ctx.cancelDrawing()
      return
    }
    if (inTextField(e.target)) return
    if (e.key === 'Backspace' && ctx.drawing.value) {
      e.preventDefault()
      ctx.removeLastBend()
      return
    }
    const mod = e.ctrlKey || e.metaKey
    if (mod && isLetterKey(e, 'z') && !e.shiftKey) {
      e.preventDefault()
      ctx.undo()
    } else if (mod && ((isLetterKey(e, 'z') && e.shiftKey) || isLetterKey(e, 'y'))) {
      e.preventDefault()
      ctx.redo()
    } else if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      ctx.store.selection &&
      !ctx.store.readOnly
    ) {
      e.preventDefault()
      ctx.deleteSelected()
    }
  }
  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
