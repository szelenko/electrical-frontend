# Terminal blocks

A terminal block is a **bar**: all its contacts are electrically joined. It can serve any line (phase, N, PE) — the potential comes from what is connected to it. A block has a colour (default grey or one of the wire colours) and a name of up to 16 characters. A green-yellow block has a thin yellow dashed frame inside its body.

## Block on a rail

Sits on a DIN rail, is always **1 module** wide and has 1 to 12 contacts in a column; each contact can be wired from the left or the right. Added with the **Terminal block** card.

![Terminal block properties](../images/en/props-block-rail.png){ width=320 loading=lazy }

The form: **Name**, **Colour**, **Number of terminals**, **Delete terminal block**.

## Row terminal block

Besides the rails, a panel has two **terminal rows** — top and bottom. Each row is its own band across the rail width and is always present (even when empty). A row block has 1 to 60 contacts; its width is half the contacts, rounded up (calculated automatically). The position is any whole number of modules from the rail start; blocks do not overlap and fit the rail width; a row holds up to 60 blocks. Each contact is wired from the top or the bottom.

Added with the **Top-row terminals** and **Bottom-row terminals** cards.

![Row terminal block properties](../images/en/props-block-row.png){ width=320 loading=lazy }

## Moving between rows

A block can be dragged from one row to the other (it lands where dropped) or moved with the **Move to the bottom row** / **Move to the top row** button: it keeps its position if free, otherwise takes the nearest free one. Wires stay connected. If the other row has no room, "There is no free space in the other row" appears. A row block cannot be moved onto a rail, nor a rail item into a row.
