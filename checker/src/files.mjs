import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SKIP = new Set(['node_modules', '.git', 'coverage', '.wings', '.next', '.turbo', '.cache'])

export function listFiles(root, sub = '.', { includeDist = false } = {}) {
  const start = join(root, sub)
  if (!existsSync(start)) return []
  const out = []
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      if (SKIP.has(name) || (!includeDist && name === 'dist')) continue
      const full = join(d, name)
      const st = statSync(full)
      if (st.isDirectory()) walk(full)
      else if (st.size < 5 * 1024 * 1024) out.push(relative(root, full).split('\\').join('/'))
    }
  }
  walk(start)
  return out
}

export const read = (root, rel) => {
  const f = join(root, rel)
  return existsSync(f) ? readFileSync(f, 'utf8') : null
}

export const isTestFile = (p) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(p)
export const isCode = (p) => /\.[cm]?[jt]sx?$/.test(p)
