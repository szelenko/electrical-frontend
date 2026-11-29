/** The three-phase variants in the API payload: busbar types (strict) and ATS phases (null / absent = 1). */
import { describe, expect, it } from 'vitest'
import { ats, busbar, content, id, rail } from '@/domain/__tests__/helpers'
import { panelContentJson } from '@/test/http'
import { InvalidPayloadError, contentToPayload, normalizeContent } from '../panels'

type Json = ReturnType<typeof panelContentJson>

const withBusbarType = (type: unknown): Json => {
  const json = panelContentJson()
  ;(json.rails[0]!.busbars as unknown[]).push({
    id: 'b1',
    type,
    colour: null,
    firstElementId: 'e1',
    count: 2,
  })
  return json
}

const atsJson = (over: Record<string, unknown> = {}) => ({
  kind: 'ats',
  id: 'a1',
  offsetModules: 0,
  widthModules: 2,
  label: '',
  marking: '',
  sidesSwapped: false,
  state: 'A',
  style: null,
  on: null,
  poles: null,
  accessoryType: null,
  phases: 1,
  ...over,
})
const readAts = (over: Record<string, unknown>) => {
  const json = panelContentJson()
  json.rails[0]!.elements = [atsJson(over) as never]
  return normalizeContent(json as never).rails[0]!.elements[0]!
}

describe('busbar type', () => {
  it.each(['L', 'LN', 'L3', 'L3N'])('reads the type %s', (type) => {
    expect(normalizeContent(withBusbarType(type) as never).rails[0]?.busbars[0]?.type).toBe(type)
  })

  it.each(['N', 'l3', '3P', '', null, undefined, 3])(
    'error: rejects the unknown type %j',
    (type) => {
      expect(() => normalizeContent(withBusbarType(type) as never)).toThrow(InvalidPayloadError)
    },
  )

  it('sends L3N as it is', () => {
    const c = content({ rails: [rail(10, 24, 150, [], [], [busbar(60, 'L3N', id(20), 2)])] })
    expect(contentToPayload(c).rails?.[0]?.busbars?.[0]?.type).toBe('L3N')
  })
})

describe('ATS phases', () => {
  it.each([1, 3])('reads phases %i', (phases) => {
    expect(readAts({ phases })).toMatchObject({ kind: 'ats', phases })
  })

  it('null reads as 1 (an old payload)', () => {
    expect(readAts({ phases: null })).toMatchObject({ phases: 1 })
  })

  it('an absent phases reads as 1', () => {
    const rest = atsJson() as Record<string, unknown>
    delete rest.phases
    expect(readAts(rest)).toMatchObject({ phases: 1 })
  })

  it('error: another number is kept as sent so that validateContent reports it', () => {
    expect(readAts({ phases: 5 })).toMatchObject({ phases: 5 })
  })

  it('round trips: a 3-phase ATS is sent with phases 3, a 1-phase one with 1', () => {
    const c = content({
      rails: [rail(10, 24, 150, [ats(20, 0, 4, { phases: 3 }), ats(21, 5, 2)])],
    })
    const sent = contentToPayload(c).rails?.[0]?.elements
    expect(sent?.map((e) => e.phases)).toEqual([3, 1])
  })
})
