// Works out which parts of the stack are present, so each check runs only
// where it applies. New stacks get their own adapter here.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { listFiles } from './files.mjs'

export function detectStack(dir) {
  const pkg = existsSync(join(dir, 'package.json')) ? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) : {}
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const migrations = ['supabase/migrations'].find((d) => existsSync(join(dir, d)))
  const vitestBin = join(dir, 'node_modules', 'vitest', 'vitest.mjs')
  const configs = listFiles(dir).filter((f) => /^(vite|vitest)\.config\.[cm]?[jt]s$/.test(f))
  return {
    pkg,
    supabase: Boolean(migrations || deps['@supabase/supabase-js']),
    migrationsDir: migrations ?? null,
    vite: Boolean(deps.vite),
    browserEnvPrefix: deps.vite ? 'VITE_' : deps.next ? 'NEXT_PUBLIC_' : null,
    vitest: existsSync(vitestBin) ? vitestBin : null,
    testConfigs: configs,
  }
}
