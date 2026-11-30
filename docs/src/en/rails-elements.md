# Rails and devices

## DIN rails

A panel has up to **8** rails. The **Rail** button adds a new one at the bottom of the rail area.

![Rail properties](../images/en/props-rail.png){ width=320 loading=lazy }

- **Distance from the previous rail, mm** — between rail axes (for the first rail, from the top of the rail area); a new rail gets 150 mm.
- **Delete rail** also removes everything on it (devices, terminal blocks, busbars) with the attached wires; it is one undo step.
- **Rail width** is one per panel, 1–60 modules (1 module = 17.5 mm), set in the panel properties. It cannot be reduced below what the mounted items need: "Rails cannot be narrower than the items mounted on them".

Everything on a rail takes whole modules, must not overlap and must fit the rail width.

## Devices

Every device has a **style**; a new device is always **on**. The defaults apply only at creation — changing the style later keeps the width and pole count.

| Style | 1 phase: modules / poles | 3 phases: modules / poles |
|---|---|---|
| Breaker | 1 / 1 | 3 / 3 |
| RCD | 2 / 2 | 4 / 4 |
| RCBO | 2 / 2 | 4 / 4 |
| Voltage relay | 2 / 2 (pole 2, N, is transit) | 4 / 4 (pole 4 is transit) |
| Switch-disconnector | 2 / 2 | 4 / 4 |
| Contactor (with coil) | 1 / 2 | 2 / 4 |
| Impulse relay (with coil) | 1 / 1 | 1 / 1 |

![Device properties](../images/en/props-device.png){ width=320 loading=lazy }

The device form: **Name** (up to 16 characters), **Marking** (up to 6), **Style**, **Width, modules**, **Number of poles**, **On**, **Input at the bottom, output at the top**, **Transit poles**.

- **Poles.** Each has an input and an output terminal; at most **4 poles per module** of width. Reducing the pole count deletes the wires on the vanished terminals (one undo step, the number of wires is shown).
- **On / off** affects the short-circuit check. On the diagram a device is toggled by clicking its handle — one undo step.
- A **transit pole** conducts regardless of the device state (for example only the phase is switched while the neutral passes through); a small mark sits next to its terminals.
- **Input at the bottom, output at the top** swaps inputs and outputs; wires stay on the same logical terminals.
- **Coil** (contactor, impulse relay): extra terminals A1 (input edge) and A2 (output edge). They **join nothing**, they only accept wires. Condition: `poles + 1 ≤ 4 × width`. A device with a coil cannot be covered by a busbar. Changing to a style without a coil deletes the wires on A1 and A2.

## ATS (automatic transfer switch)

A separate kind of element with states **A**, **B** and **0**; at least **2 modules** wide (default 2 for 1 phase, 4 for 3 phases). It has no pole count, no "on" state and no transit.

![ATS properties](../images/en/props-ats.png){ width=320 loading=lazy }

- **Phases**: 1 or 3. Inputs: source A (L, N or L1 L2 L3 N) and source B; outputs: L, N (or L1 L2 L3 N).
- In state A the output is joined to the source A input, in state B to source B, in state 0 to nothing. The ATS never joins sources A and B to each other.
- Going from 3 to 1 phase deletes the wires on the L2 and L3 terminals; 1 to 3 deletes nothing. The width does not change.
- The kind (device or ATS) cannot be changed after creation.

## Accessories

The surge protector, socket and indicator lamp have no poles or state; their terminals **join nothing** (they are a load or a protection) and a busbar never covers them. The type is fixed at creation.

| Type | Phases | Default width | Terminals (input edge → output edge) |
|---|---|---|---|
| Surge protector | 1 | 2 | L, N → PE |
| Surge protector | 3 | 4 | L1 L2 L3 N → PE |
| Socket | — | 3 | L, N, PE → — |
| Indicator lamp | 1 | 1 | L, N → — |
| Indicator lamp | 3 | 1 | L1 L2 L3 N → — |

The accessory form: **Name**, **Marking**, **Width**, **Phases** (for the surge protector and lamp), **Inputs at the bottom, outputs at the top**. Going from 3 to 1 phase keeps the wires on the shared terminals (L/L1, N, PE) and deletes those on L2/L3.

## Moving, copying, deleting

Drag an item to another place or another rail; with `Ctrl` (`Cmd`) a copy without wires is created. Deleting also removes the attached wires. Name and marking are free text, their length counts Unicode characters; a `n/16` counter sits by the field.
