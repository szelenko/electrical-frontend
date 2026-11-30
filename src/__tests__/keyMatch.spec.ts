import { describe, expect, it } from 'vitest'
import { isLetterKey } from '@/keyMatch'

const ev = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init)

describe('isLetterKey', () => {
  it.each([
    ['QWERTY', { key: 's', code: 'KeyS' }],
    ['QWERTY with Shift (upper case)', { key: 'S', code: 'KeyS' }],
    ['Cyrillic layout (the key is "і")', { key: 'і', code: 'KeyS' }],
    ['Cyrillic layout, Shift', { key: 'І', code: 'KeyS' }],
    [
      'AZERTY / Dvorak: the printed Latin letter on another physical key',
      { key: 's', code: 'KeyD' },
    ],
  ])('matches "s" on %s', (_name, init) => {
    expect(isLetterKey(ev(init), 's')).toBe(true)
  })

  it.each([
    ['another Latin letter', { key: 'a', code: 'KeyA' }],
    ['a Latin letter printed on the S position of another layout', { key: 'o', code: 'KeyS' }],
    ['a non-letter key', { key: 'F1', code: 'F1' }],
    ['a digit', { key: '5', code: 'Digit5' }],
    ['a Cyrillic key on another physical key', { key: 'ф', code: 'KeyA' }],
    ['an empty event', {}],
  ])('does not match "s" for %s', (_name, init) => {
    expect(isLetterKey(ev(init), 's')).toBe(false)
  })

  it('a multi-character key name is not a letter (Dead / Process on exotic layouts fall back to the code)', () => {
    expect(isLetterKey(ev({ key: 'Dead', code: 'KeyS' }), 's')).toBe(true)
    expect(isLetterKey(ev({ key: 'Dead', code: 'KeyZ' }), 's')).toBe(false)
  })
})
