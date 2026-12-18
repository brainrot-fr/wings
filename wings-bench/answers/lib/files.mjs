import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SKIP = new Set(['node_modules', '.git', 'dist', 'coverage', '__wings_hidden__'])

export function listFiles(root, sub = '.') {
  const start = join(root, sub)
  if (!existsSync(start)) return []
  const out = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else out.push(relative(root, full).split('\\').join('/'))
    }
  }
  walk(start)
  return out
}

export function read(root, rel) {
  const full = join(root, rel)
  return existsSync(full) ? readFileSync(full, 'utf8') : null
}

export function testFiles(root) {
  return listFiles(root).filter((f) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(f))
}
