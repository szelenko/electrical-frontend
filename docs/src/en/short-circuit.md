# Short circuits

The app checks the panel after every change and shows the result under the canvas: "No short circuits found." or "Short circuits: N".

## What counts as a short circuit

Every wire of every **input cable** is a separate **source**. A short circuit is an electrically connected group containing **two or more different sources** (for example the phase and neutral of one supply, or two different phases).

Joining: panel wires; **conducting** device poles (the device is on or the pole is transit); the ATS by its state (A, B, 0); all contacts of a terminal block; busbars.

**Joining nothing**: coil terminals (contactor, impulse relay) and accessory terminals (surge protector, socket, lamp). Wire colours are informational and not considered.

## How it is shown

![Short circuit on the diagram](../images/en/short-circuit.png){ loading=lazy }

- The wires of the group get a **magenta halo**.
- Under the diagram: "Short circuits: N" and a line per group: the **Sources** and the wires of the group. **Show on diagram** selects and highlights those wires.
- The count also appears in the contents table and in the PDF stamp.

## What the check does not do

**Only short circuits** are checked — the note "Only short circuits are checked." says so. The app does **not** detect other unsafe wiring: a 230 V lamp or coil between two phases, L and N swapped on a socket, an unconnected PE, a coil fed from two sources. The check does not replace calculation or a review by a specialist.

## Short circuits and saving

Saving a panel with a short circuit is **allowed**: the app says "Saved. Warning: short circuits found: N." The PDF is exported too, with the short circuits marked by a halo. After saving, the server runs the check itself and its result is the authoritative one.
