import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readGitCommit } from '../gitCommit'

const H40 = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const H64 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
const OTHER = 'ffffffffffffffffffffffffffffffffffffffff'

let tmp: string

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'git-commit-'))
})
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

function file(path: string, content: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

/** A plain `.git` directory with HEAD (and optional extras); returns its path. */
function gitDir(head: string, extra: Record<string, string> = {}): string {
  const dir = join(tmp, '.git')
  file(join(dir, 'HEAD'), head)
  for (const [name, content] of Object.entries(extra)) file(join(dir, name), content)
  return dir
}

describe('readGitCommit: APP_COMMIT', () => {
  it('wins over .git', () => {
    const dir = gitDir(`${OTHER}\n`)
    expect(readGitCommit(dir, { APP_COMMIT: H40 })).toBe(H40.slice(0, 7))
  })

  it.each([
    ['40 hex', H40],
    ['64 hex', H64],
    ['uppercase', H40.toUpperCase()],
  ])('shortens %s to 7 lowercase characters', (_n, value) => {
    expect(readGitCommit(join(tmp, 'missing'), { APP_COMMIT: value })).toBe(
      value.toLowerCase().slice(0, 7),
    )
  })

  it.each([
    ['too short', 'abc1234'],
    ['41 characters', `${H40}a`],
    ['non-hex', 'z'.repeat(40)],
    ['empty', ''],
  ])('falls back to .git when invalid (%s)', (_n, value) => {
    const dir = gitDir(`${OTHER}\n`)
    expect(readGitCommit(dir, { APP_COMMIT: value })).toBe('fffffff')
  })

  it('returns an empty string when invalid and there is no .git', () => {
    expect(readGitCommit(join(tmp, 'missing'), { APP_COMMIT: 'nope' })).toBe('')
  })
})

describe('readGitCommit: .git directory', () => {
  it('reads a loose ref', () => {
    const dir = gitDir('ref: refs/heads/main\n', { 'refs/heads/main': `${H40}\n` })
    expect(readGitCommit(dir, {})).toBe(H40.slice(0, 7))
  })

  it('reads a ref that exists only in packed-refs', () => {
    const dir = gitDir('ref: refs/heads/main\n', {
      'packed-refs': `# pack-refs with: peeled\n${OTHER} refs/heads/other\n${H40} refs/heads/main\n`,
    })
    expect(readGitCommit(dir, {})).toBe(H40.slice(0, 7))
  })

  it('prefers the loose ref over packed-refs', () => {
    const dir = gitDir('ref: refs/heads/main\n', {
      'refs/heads/main': H40,
      'packed-refs': `${OTHER} refs/heads/main\n`,
    })
    expect(readGitCommit(dir, {})).toBe(H40.slice(0, 7))
  })

  it.each([
    ['40 hex', H40],
    ['64 hex', H64],
  ])('reads a detached HEAD (%s)', (_n, hash) => {
    expect(readGitCommit(gitDir(`${hash}\n`), {})).toBe(hash.slice(0, 7))
  })

  it('returns an empty string when the ref is unknown', () => {
    const dir = gitDir('ref: refs/heads/gone\n', { 'packed-refs': `${H40} refs/heads/main\n` })
    expect(readGitCommit(dir, {})).toBe('')
  })

  it('does not match a ref by suffix only', () => {
    const dir = gitDir('ref: refs/heads/main\n', {
      'packed-refs': `${OTHER} refs/heads/feature/main\n`,
    })
    expect(readGitCommit(dir, {})).toBe('')
  })
})

describe('readGitCommit: .git file and worktrees', () => {
  it('follows a relative gitdir:', () => {
    const real = join(tmp, 'modules', 'x')
    file(join(real, 'HEAD'), `${H40}\n`)
    const dotGit = join(tmp, 'work', '.git')
    file(dotGit, 'gitdir: ../modules/x\n')
    expect(readGitCommit(dotGit, {})).toBe(H40.slice(0, 7))
  })

  it('follows an absolute gitdir:', () => {
    const real = join(tmp, 'real')
    file(join(real, 'HEAD'), `${H64}\n`)
    const dotGit = join(tmp, 'work', '.git')
    file(dotGit, `gitdir: ${real}\n`)
    expect(readGitCommit(dotGit, {})).toBe(H64.slice(0, 7))
  })

  it.each([
    ['relative', '../..'],
    ['absolute', ''],
  ])('resolves refs through a %s commondir (worktree)', (kind, rel) => {
    const common = join(tmp, 'main', '.git')
    file(join(common, 'refs/heads/feature'), `${H40}\n`)
    const wt = join(common, 'worktrees', 'wt')
    file(join(wt, 'HEAD'), 'ref: refs/heads/feature\n')
    file(join(wt, 'commondir'), kind === 'relative' ? rel : common)
    const dotGit = join(tmp, 'wt-checkout', '.git')
    file(dotGit, `gitdir: ${wt}\n`)
    expect(readGitCommit(dotGit, {})).toBe(H40.slice(0, 7))
  })

  it('reads packed-refs from the commondir of a worktree', () => {
    const common = join(tmp, 'main', '.git')
    file(join(common, 'packed-refs'), `${H40} refs/heads/feature\n`)
    const wt = join(common, 'worktrees', 'wt')
    file(join(wt, 'HEAD'), 'ref: refs/heads/feature\n')
    file(join(wt, 'commondir'), '../..\n')
    const dotGit = join(tmp, 'co', '.git')
    file(dotGit, `gitdir: ${wt}\n`)
    expect(readGitCommit(dotGit, {})).toBe(H40.slice(0, 7))
  })
})

describe('readGitCommit: nothing usable', () => {
  it('returns an empty string for a missing .git', () => {
    expect(readGitCommit(join(tmp, 'nope'), {})).toBe('')
  })

  it('returns an empty string for an empty HEAD', () => {
    expect(readGitCommit(gitDir(''), {})).toBe('')
  })

  it.each([['garbage'], ['ref: '], [`${H40}zz`], ['abc1234']])(
    'returns an empty string for HEAD %j',
    (head) => {
      expect(readGitCommit(gitDir(head), {})).toBe('')
    },
  )

  it('returns an empty string for a .git file without gitdir:', () => {
    const dotGit = join(tmp, '.git')
    file(dotGit, 'not a pointer\n')
    expect(readGitCommit(dotGit, {})).toBe('')
  })

  it('returns an empty string when the gitdir: target is missing', () => {
    const dotGit = join(tmp, '.git')
    file(dotGit, 'gitdir: ./nowhere\n')
    expect(readGitCommit(dotGit, {})).toBe('')
  })

  it('always yields either 7 characters or nothing', () => {
    for (const hash of [H40, H64]) {
      expect(readGitCommit(gitDir(hash), {})).toHaveLength(7)
    }
  })
})
