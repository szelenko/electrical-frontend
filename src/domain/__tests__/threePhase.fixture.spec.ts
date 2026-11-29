/** The shared short-circuit fixture covers the three-phase variants, and the client reads every such case. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeContent } from '@/api/panels'
import { checkShortCircuits } from '../shortCircuit'
import { validateContent } from '../validateContent'

interface Case {
  name: string
  panel: Parameters<typeof normalizeContent>[0]
  expected: { valid: boolean; groups?: { sources: string[]; wireIds: string[] }[] }
}
const file = resolve(process.cwd(), '../shared/fixtures/short-circuit-cases.json')
const cases = (JSON.parse(readFileSync(file, 'utf8')) as { cases: Case[] }).cases
const threePhase = cases.filter((c) =>
  /"type":"L3N?"|"kind":"ats"[^}]*"phases":3/.test(JSON.stringify(c.panel)),
)

describe('shared fixture: three-phase cases', () => {
  it('contains L3 and L3N busbar cases, both short and no-short outcomes', () => {
    const text = JSON.stringify(cases.map((c) => c.panel))
    expect(text).toContain('"type":"L3"')
    expect(text).toContain('"type":"L3N"')
    const outcomes = threePhase.map((c) => (c.expected.groups ?? []).length > 0)
    expect(outcomes).toContain(true)
    expect(outcomes).toContain(false)
  })

  it('the three-phase cases are read strictly and the valid ones agree with the check and the validator', () => {
    expect(threePhase.length).toBeGreaterThan(0)
    for (const c of threePhase) {
      const content = normalizeContent(c.panel)
      if (!c.expected.valid) continue
      expect([c.name, validateContent(content)]).toEqual([c.name, []])
      expect([c.name, checkShortCircuits(content).length]).toEqual([
        c.name,
        c.expected.groups?.length ?? 0,
      ])
    }
  })
})
