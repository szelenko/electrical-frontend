# Busbars

A busbar joins the **inputs** of adjacent devices on one rail — handy to feed several breakers from one supply.

## Types

| Type | Feeds (left to right) |
|---|---|
| `Busbar L` | L |
| `Busbar L+N` | L, N |
| `Busbar 3P` | L1, L2, L3 |
| `Busbar 3P+N` | L1, L2, L3, N |

The 3P types are offered by the add dialog in **3 phases** mode. **Feeds** are terminals at the left end of the busbar where wires attach. The default colour of a new wire from a feed: L/L1 brown, L2 black, L3 grey, N blue.

## Adding

1. Select the device the busbar should start at.
2. **Add element** → a busbar card in the **Terminals and busbars** group.

The busbar covers that device and the free adjacent devices to its right (at least two devices in total). If there are none, the card is unavailable with the reason "There is no free adjacent device to the right of the device".

## Length

Change the length by **dragging the right edge** of the selected busbar or in the **Number of devices** field (2–60). The busbar follows the devices when they move. Up to 30 busbars per rail.

![Busbar properties](../images/en/props-busbar.png){ width=320 loading=lazy }

The form: **Type**, **Number of devices**, **Colour** (appearance only), **Delete busbar**. A green-yellow busbar has a thin yellow dashed frame inside its body.

## Electrics

- `L`: feed L joins the input of the first pole of every covered device.
- `L+N`: feed N joins the input of the second pole of every device with at least 2 poles.
- `3P` / `3P+N`: phases are assigned **per device by pole count** (1 pole — the next phase; 2 — phase and N; 3 — three phases; 4 — three phases and N). The phase counter runs left to right: L1, L2, L3, L1 again… The diagram labels the phase at every covered pole. Inserting, removing or changing the pole count of a device under the busbar **re-phases** the devices after it; wires are not touched.
- A `3P` busbar has no N feed, so the N pole of the devices under it stays unjoined — the editor shows a **warning** (not an error; saving is allowed). Choose `3P+N` to join it.

## Changing the type and deleting

Changing the type deletes the wires on feeds the new type does not have (for example `3P+N` → `3P` drops N); the rest stay. The app reports how many wires were removed. Deleting a device under a busbar reduces its device count; a busbar left with fewer than two devices is deleted with the wires on its feeds.

## When a busbar is invalid

A busbar is valid only if all covered items exist, are **devices** (not an ATS, accessory or terminal block), stand side by side, have the same input placement, have no coil (contactor, impulse relay) and are not covered by another busbar. Otherwise the busbar is highlighted as an error, the reason is described in the form, and the server rejects saving.
