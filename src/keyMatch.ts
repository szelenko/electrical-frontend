/**
 * Does the event press the letter key `letter` (lower case Latin)? A Latin character wins, so
 * AZERTY and Dvorak follow what is printed on the key; on a non-Latin layout (Cyrillic) the
 * physical position (`code`) decides.
 */
export function isLetterKey(e: KeyboardEvent, letter: string): boolean {
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase() === letter
  return e.code === `Key${letter.toUpperCase()}`
}
