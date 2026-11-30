import { shallowRef } from 'vue'
import { defineStore } from 'pinia'

/** What the app menu can ask the open editor (PanelView) to do; both flush a pending field edit first. */
export interface EditorActions {
  save: () => Promise<void>
  /** Validates the content, then opens the "Save as" dialog. */
  saveAs: () => Promise<void>
  /**
   * Before something that leaves the open panel (create, import): commits a pending edit and asks
   * the unsaved-changes confirmation. When approved, the next route guard lets the navigation through.
   */
  confirmLeave: () => Promise<boolean>
  /** The thing that needed the approval was abandoned: the approval is withdrawn. */
  cancelLeave: () => void
}

/**
 * Bridge between the app menu (outside the editor) and the editor view, which owns the notices and
 * the dialog. The view registers while mounted; `null` means no editor is open.
 */
export const useEditorActionsStore = defineStore('editorActions', () => {
  const actions = shallowRef<EditorActions | null>(null)

  function register(value: EditorActions) {
    actions.value = value
  }

  /** Only the registration that is still current is dropped (a reused view re-registers first). */
  function unregister(value: EditorActions) {
    if (actions.value === value) actions.value = null
  }

  return { actions, register, unregister }
})
