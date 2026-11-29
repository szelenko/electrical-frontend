/** Default wire colour from the start contact (W3, extended for coloured terminal blocks). */
import { endpointKey, type Endpoint, type PanelContent, type WireColour } from './panelContent'

/** Default colour of a wire started on a busbar feed, by feed role (0 = L/L1, 1 = N, 2 = L2, 3 = L3). */
export const FEED_COLOURS: Readonly<Record<number, WireColour>> = {
  0: 'brown',
  1: 'blue',
  2: 'black',
  3: 'grey',
}

/**
 * A cable-wire contact gives its wire's colour; a contact of a coloured terminal block gives the
 * block's colour; a busbar feed gives its role colour (L/L1 brown, L2 black, L3 grey, N blue); otherwise a pole or terminal gives the
 * colour of the first wire (in draw order) already attached to it; otherwise `fallback`.
 */
export function defaultWireColour(
  content: PanelContent,
  start: Endpoint,
  fallback: WireColour,
): WireColour {
  if (start.kind === 'cableWire') {
    for (const cable of [...content.inputCables, ...content.outputCables]) {
      const wire = cable.wires.find((w) => w.id === start.cableWireId)
      if (wire) return wire.colour
    }
    return fallback
  }
  if (start.kind === 'terminal') {
    const blocks = [
      ...content.terminalRow,
      ...content.bottomTerminalRow,
      ...content.rails.flatMap((r) => r.terminalBlocks),
    ]
    const colour = blocks.find((b) => b.id === start.terminalBlockId)?.colour
    if (colour) return colour
  }
  if (start.kind === 'busbar') {
    return FEED_COLOURS[start.feedIndex] ?? 'brown'
  }
  const key = endpointKey(start)
  const attached = content.wires.find(
    (w) => endpointKey(w.start) === key || endpointKey(w.end) === key,
  )
  return attached?.colour ?? fallback
}
