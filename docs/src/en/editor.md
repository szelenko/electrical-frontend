# Editor overview

The editor opens when you click a panel in the list; to return to the list use **File → My panels** or click the application title. Everything you change lives in the browser memory first and reaches the server only when you press **Save** ([Saving](saving.md)).

![Editor with the main areas](../images/en/editor.png){ loading=lazy }

## Parts of the window

1. **App bar.** It holds the editor toolbar (on a wide screen) and action buttons; on the left are the **File**, **Settings** and **Help** menus (one ☰ button on a narrow screen).
2. **Panel heading.** Name, **Rename**, **Delete** (to the trash), **Export PDF** and the indicator "All changes saved" / "● Unsaved changes".
3. **Canvas.** The panel diagram.
4. **Properties panel.** The form of the selected item; with nothing selected, the panel properties.
5. **Bottom area.** "Short circuits: N" (or "No short circuits found.") and the **Contents table** button. Short-circuit highlighting and the casing of energised wires update instantly after every change, including toggling a device on or off.

## Toolbar

- **Undo** and **Redo**; the tooltip names the action ("Undo: Add wire"), and when there is nothing to do, "Nothing to undo".
- **Delete selected** (`Delete`).
- **Wire colour** and **Wire cross-section, mm²** — values for new wires.
- **Rail**, **Input cable**, **Output cable** add the corresponding items.
- **Add element** (the **+** button) opens the dialog with devices, terminal blocks and busbars.
- **Translucent mode** and **Fullscreen mode**.

On a narrow screen the add buttons collapse into the **More actions** menu. A button that cannot be used now explains why in its tooltip: "Add a rail first", "There is no free space on the rail", "Limit reached: 8 rails", and so on.

## The "Add element" dialog

Cards are grouped as **Protection**, **Switching**, **Loads** and **Terminals and busbars**. The **Number of phases of new elements** switch — **1 phase** or **3 phases** — sets the defaults of new cards: in 3-phase mode the breaker gets three poles, the RCD, RCBO, voltage relay and switch-disconnector and contactor four (the contactor takes 2 modules), the ATS, surge protector and lamp become 3-phase, and busbars become `Busbar 3P` / `Busbar 3P+N`. The mode is remembered in the browser. An unavailable card explains why.

![Add element dialog](../images/en/add-element.png){ width=420 loading=lazy }

A new element lands on the first free place of the **selected** rail (or the rail of the selected element), or of the first rail when nothing is selected.

## Canvas

- **Click** selects an item, wire, rail or cable; clicking an empty spot clears the selection.
- **Dragging an item** moves it (snapping to whole modules); if the place is taken, the item returns and an explanation appears. With `Ctrl` (`Cmd`) held at the drop, a **copy** with all settings but without wires is created.
- **Mouse wheel** zooms around the cursor, the **Zoom in** / **Zoom out** buttons around the centre, **Fit** fits the whole drawing to the window.
- **Dragging an empty spot** pans the diagram.
- **Fullscreen mode** expands the app to the full screen; leave it with the same button or `Esc`.
- **Translucent mode** makes bodies see-through so the wires beneath are visible and reachable. Moving and copying items is disabled there; selecting, toggling a device, drawing and editing wires still work. The mode is remembered in the browser and is not part of the panel.

![Translucent mode](../images/en/canvas-translucent.png){ loading=lazy }

Zoom and position change only the view, never the panel.

## Properties

Click an item and its form opens on the right. A value changed in a field is applied when the field loses focus or `Enter` is pressed; `Esc` cancels editing the field. With nothing selected the **Panel** properties show: **Width of all rails, modules** (1–60, default 60), **Input cable side** and **Output cable side**.

![Panel properties](../images/en/props-panel.png){ width=320 loading=lazy }

The forms of individual items are described in [Rails and devices](rails-elements.md), [Terminal blocks](terminal-blocks.md), [Busbars](busbars.md), [Cables](cables.md) and [Wires](wires.md).

## Undo and redo

Every action is one history step; a drag is one step too. The history keeps up to 200 steps. A deletion that took wires with it is undone together with them. Undoing back to the saved state makes the panel "clean" again.

## Deleting

`Delete` (or `Backspace`) or the **Delete selected** button removes the selection together with its attached wires; the app says how many wires were removed ("Removed N wires"). It is one undo step.

## Contents table

The **Contents table** button expands a text description of the panel: cables, rails, devices, terminal blocks, busbars, wires and short circuits. The same table goes into the PDF.

![Contents table](../images/en/summary.png){ loading=lazy }

## Old panels

Panels created with the old layout are **converted automatically** when opened. If wire routes had to change, a notice appears ("The routes of N wires were updated for the new layout") and the panel becomes "modified" — save it.
