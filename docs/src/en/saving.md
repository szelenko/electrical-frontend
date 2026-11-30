# Saving

## How to save

**File → Save** (`Ctrl+S`) writes the **whole panel** to the server. The panel heading has an indicator that shows "● Unsaved changes" or "All changes saved". On success "Saved." appears.

## Save as

**File → Save as…** (`Ctrl+Shift+S`) creates a **new panel** from the current content, unsaved changes included. Type a name (the default is `<name> (copy)`; the rules are those of a new panel) and the new panel opens. The original stays as it was last saved and its unsaved changes are discarded: they are already in the copy. If the copy has a short circuit the app warns you, as when saving. The item is unavailable for a trashed panel.

While there are unsaved changes the app guards your work: leaving the page or closing the tab asks "There are unsaved changes. Leave the page without saving?"

## Saving with a short circuit

A panel with a short circuit **can be saved**. The app notes "Saved. Warning: short circuits found: N." and the list of groups stays under the diagram.

![Saved with a short-circuit warning](../images/en/save-short-circuit.png){ loading=lazy }

## The server rejected the changes

If the server finds a constraint violation (for example a busbar covers a device that does not exist), "The server rejected the changes:" appears with a list and the problem items are highlighted on the diagram ("Items with errors are highlighted on the diagram."). Fix them and save again.

## Version conflict: "The panel was changed elsewhere"

A panel has a version number. If you opened the same panel in a second tab or on another device and saved changes there, saving in the first tab shows the **The panel was changed elsewhere** dialog: "The saved version of the panel is newer than the one you are editing. Your changes were not written so that nothing is overwritten."

![Version conflict](../images/en/save-conflict.png){ width=480 loading=lazy }

What to do:

- **Load the latest version (discard my changes)** — the editor loads the current panel; your unsaved changes are lost. This is the simplest way out when you need the changes from the other tab.
- **Continue editing (saving is disabled)** — stay in the current diagram, for example to look at it or take a screenshot. **Save** is disabled and a banner reminds you: "The panel was changed elsewhere. Saving is disabled."

The app never silently overwrites someone else's changes. To avoid losing work, do not edit one panel in several places at once.

## Other errors

| Message | Cause |
|---|---|
| "The session has ended. Sign in again — your changes stay in the editor…" | The session expired; sign in and save again. |
| "No connection to the server. Try saving again." | Network problem. |
| "The panel was deleted or moved to the trash. It cannot be saved." | The panel was deleted elsewhere. |
| "Identifier conflict…" | An item is already used in another panel; your changes stay in the editor. |
