/**
 * Keeps `shared/fixtures/print-schematic.svg` equal to what `renderSchematicSvg` produces for the
 * full panel. The backend PHPUnit suite feeds the same file through its SvgSanitizer, so a drift
 * between the two sanitizers (or a new attribute in the print markup) is caught on both sides.
 *
 * Regenerate after an intended change of the print drawing:
 *   UPDATE_FIXTURES=1 npx vitest run src/editor/__tests__/printSchematic.fixture.spec.ts
 * `shared/` is mounted read-only in the dev pod: write elsewhere with `FIXTURE_OUT=<file>` (for
 * example `/var/www/app/print-schematic.svg`) and copy the file to `shared/fixtures/` on the host.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { i18n } from '@/i18n'
import { renderSchematicSvg } from '../printSvg'
import { fullPrintPanel } from './fullPrintPanel'

const FIXTURE = resolve(process.cwd(), '../shared/fixtures/print-schematic.svg')

function render(): string {
  const content = fullPrintPanel()
  return `${renderSchematicSvg(content, checkShortCircuits(content))}\n`
}

beforeEach(() => {
  i18n.global.locale.value = 'uk'
})

describe('shared fixture print-schematic.svg', () => {
  it('renders the same bytes twice (deterministic, no random ids or timestamps)', () => {
    expect(render()).toBe(render())
  })

  it('contains the short-circuit halo, so the backend sanitizer sees every drawing style', () => {
    const svg = render()
    expect(svg).toContain('#ff00ff')
    expect(svg).toContain('stroke-dasharray')
    expect(svg).toContain('Noto Sans')
  })

  it('equals the committed file (UPDATE_FIXTURES=1 regenerates it)', () => {
    const current = render()
    const update = process.env.UPDATE_FIXTURES === '1'
    if (update) writeFileSync(process.env.FIXTURE_OUT ?? FIXTURE, current)
    // with FIXTURE_OUT the file is written elsewhere (shared/ is read-only in the pod): the host
    // copies it over the fixture and the next run compares
    const writtenElsewhere = update && Boolean(process.env.FIXTURE_OUT)
    const problem = writtenElsewhere
      ? ''
      : !existsSync(FIXTURE)
        ? 'shared/fixtures/print-schematic.svg is missing: run with UPDATE_FIXTURES=1 (see the file header)'
        : readFileSync(FIXTURE, 'utf8') === current
          ? ''
          : 'shared/fixtures/print-schematic.svg is out of date with renderSchematicSvg: regenerate it with ' +
            'UPDATE_FIXTURES=1 (FIXTURE_OUT=<file> when shared/ is read-only), commit it and tell test-writer ' +
            'so the backend test runs on the new file'
    expect(problem).toBe('')
  })
})
