# Wires

A wire joins two points: a pole terminal of a device, an ATS input or output, a coil or accessory terminal, a terminal-block contact, a cable wire or a busbar feed.

## Drawing

1. Click the start terminal — a wire begins and a line follows the cursor.
2. Click free spots of the canvas to add **bends**; lines are always orthogonal (horizontal and vertical).
3. Click the end terminal — the wire is done.

If the last bend is not aligned with the end terminal, the app adds one more right angle so that the last segment enters the terminal squarely. A finished wire is always orthogonal.

`Ctrl+Z` removes the last bend (with no bends, it cancels the wire), `Backspace` only removes the last bend (with no bends it does nothing), `Esc` cancels the wire. Clicking the terminal the wire started from also cancels it. The two ends must be different terminals. The hint above the diagram reminds you: "Click on the canvas to add a bend and on a terminal to finish the wire…".

![Drawing a wire](../images/en/wire-drawing.png){ loading=lazy }

Limits: up to 5000 wires per panel, up to 50 bends per wire and up to 20,000 bends per panel.

## Colour and cross-section

On the toolbar set the **Wire colour** and **Wire cross-section, mm²** (1, 1.5, 2.5, 4, 6) for new wires; the cross-section only changes the line thickness. The default colour of a new wire depends on its start terminal:

1. a cable wire — the colour of that wire;
2. a coloured terminal-block contact — the block colour;
3. a busbar feed — by role: L/L1 brown, L2 black, L3 grey, N blue;
4. otherwise the colour of a wire already attached to that terminal;
5. otherwise the colour from the toolbar.

Wire colours do not depend on the theme and are not used by the short-circuit check. A green-yellow wire is drawn green with a yellow dash pattern. 

## Wire casing means energised

A wire that is connected to an input cable through switched-on devices (transit poles, busbars, terminal bars, an ATS in A or B) is drawn with an opaque **casing** (a thin band around the wire). Behind an off breaker, or behind an ATS in state "0", there is no casing. Input N and PE count as energised too. The casing is light in the dark theme and dark in the light theme.

The casing updates instantly when you toggle a device. If there is a short circuit, the magenta halo is still visible around the casing.

## Selecting and editing

Click a wire — its form ("Wire #N") and white bend markers appear.

![Wire properties](../images/en/props-wire.png){ width=320 loading=lazy }

- **Drag** a marker to move a bend.
- **Double-click the line** to add a bend on that segment, **a marker** to delete it.
- **Re-route** drops your bends and builds an **automatic route** between the wire's ends.
- **Colour** and **Cross-section, mm²** change an existing wire; **Delete wire** removes it.

Every bend change is one undo step. When you move a device or change the rail width or cable sides, the app adjusts wire routes itself: it shifts them, rebuilds automatic ones or repairs the end segments of your own.

Wires are drawn **under** the bodies of devices, blocks and busbars; terminals and toggle zones are above the wires. To reach a wire under a body, use the translucent mode.
