// Read-only git helpers. The checker never changes the person's index or history.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return { ok: r.status === 0, out: r.stdout ?? '', err: r.stderr ?? '' }
}

export function isRepo(dir) {
  return git(dir, ['rev-parse', '--is-inside-work-tree']).ok
}

export function resolveRef(dir, ref) {
  const r = git(dir, ['rev-parse', '--verify', `${ref}^{commit}`])
  return r.ok ? r.out.trim() : null
}

// Files that differ between `base` and the working tree, untracked ones included.
// Returns [{ path, status: 'A' | 'M' | 'D' }].
export function changedFiles(dir, base) {
  const out = new Map()
  for (const line of git(dir, ['diff', '--name-status', '--no-renames', base]).out.split('\n')) {
    const [s, p] = line.split('\t')
    if (p) out.set(p, s[0] === 'A' ? 'A' : s[0] === 'D' ? 'D' : 'M')
  }
  for (const p of git(dir, ['ls-files', '--others', '--exclude-standard']).out.split('\n')) {
    if (p) out.set(p, 'A')
  }
  return [...out].map(([path, status]) => ({ path, status }))
}

export function baseContent(dir, base, path) {
  const r = git(dir, ['show', `${base}:${path}`])
  return r.ok ? r.out : null
}

export function currentContent(dir, path) {
  const full = join(dir, path)
  return existsSync(full) ? readFileSync(full, 'utf8') : null
}
