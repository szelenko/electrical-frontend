import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const SHORT_LENGTH = 7

function read(path: string): string | null {
  try {
    return readFileSync(path, 'utf8').trim()
  } catch {
    return null
  }
}

/** `.git` may be a file (`gitdir: <path>`, worktrees and submodules); returns the real git dir. */
function resolveGitDir(gitPath: string): string | null {
  if (!existsSync(gitPath)) return null
  if (statSync(gitPath).isDirectory()) return gitPath
  const target = /^gitdir:\s*(.+)$/m.exec(read(gitPath) ?? '')?.[1]?.trim()
  if (!target) return null
  return isAbsolute(target) ? target : resolve(dirname(gitPath), target)
}

/** Shared refs of a linked worktree live in the directory named by `commondir`. */
function commonDir(gitDir: string): string {
  const common = read(join(gitDir, 'commondir'))
  if (!common) return gitDir
  return isAbsolute(common) ? common : resolve(gitDir, common)
}

function refHash(gitDir: string, ref: string): string | null {
  const common = commonDir(gitDir)
  for (const dir of [gitDir, common]) {
    const loose = read(join(dir, ref))
    if (loose && HASH.test(loose)) return loose
  }
  const packed = read(join(common, 'packed-refs'))
  const line = packed?.split('\n').find((l) => l.endsWith(` ${ref}`))
  const hash = line?.split(' ')[0] ?? ''
  return HASH.test(hash) ? hash : null
}

/** The first 7 characters of a full (40 or 64 hex) hash, or `''` when it is not one. */
function shorten(value: string): string {
  const hash = value.trim().toLowerCase()
  return HASH.test(hash) ? hash.slice(0, SHORT_LENGTH) : ''
}

/**
 * Short (7 characters) commit hash of the build: `APP_COMMIT` (image build arg) wins, otherwise
 * it is read from the git directory without the git binary (HEAD -> loose ref -> packed-refs, or a
 * detached HEAD). `gitDir` is the `.git` path (a directory, or a file `gitdir: <path>`). Returns
 * `''` when nothing valid is found.
 *
 * In dev the result is computed once when the Vite config loads: restart the dev server after a
 * commit to refresh it.
 */
export function readGitCommit(gitDir: string, env: Record<string, string | undefined>): string {
  const fromEnv = shorten(env.APP_COMMIT ?? '')
  if (fromEnv) return fromEnv
  const dir = resolveGitDir(gitDir)
  if (dir === null) return ''
  const head = read(join(dir, 'HEAD'))
  if (!head) return ''
  if (!head.startsWith('ref: ')) return shorten(head)
  const hash = refHash(dir, head.slice(5).trim())
  return hash ? shorten(hash) : ''
}
