# Cables

Cables are the entry and exit points of the panel. **Every wire of a cable** is a separate connection point for panel wires.

## Input cable

A panel always has at least one input cable (the last one cannot be deleted), at most 20. A new panel is created with one. The **Input cable** button adds another.

![Input cable properties](../images/en/props-cable-input.png){ width=320 loading=lazy }

The form: **Mark (drawn next to the cable)** (up to 16 characters), **Voltage, V** (default 230), **Frequency, Hz** (50), **Cross-section, mm²** (4) and **Cable wires**. The three values are the cable's text rating ("230 V / 50 Hz / 4 mm²"); they do not affect any calculation.

Every wire of an input cable is a separate **source** in the [short-circuit check](short-circuit.md).

## Output cable

A cable coming into the panel from lighting or sockets; up to 100. The **Output cable** button.

The form: **Mark**, **Description** (up to 255 characters), **Load** — **Socket** (default) or **Lighting** (changes only the icon) — and the cable wires.

## Cable wires

A cable has 1 to 4 wires; each has a colour (black, brown, red, blue, grey, green-yellow). A new cable gets two wires: brown and blue. **Add cable wire** adds one; each wire has a colour select and a delete button (the last wire cannot be deleted). Deleting a wire or a cable also deletes the panel wires attached to it — the app tells how many; it is one undo step.

## Cable sides

In the panel properties set the **Input cable side** and **Output cable side**: **Top**, **Bottom**, **Left**, **Right** (by default inputs on top, outputs at the bottom). Any combination is valid, including both kinds on the same side — then inputs come first, then outputs.

- Changing a side is one undo step; wires attached to cables that changed side are **re-routed automatically** (your own bends are dropped).
- A side without cables takes no space.
- When cables do not fit in one row they wrap to the next line; the automatic route passes between cable boxes and never crosses one.

On the diagram a cable is captioned "In N" / "Out N" (the number within its kind) and its mark; the full text is in the tooltip.
