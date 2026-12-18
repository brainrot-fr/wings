// Runs the project's own vitest and reads its JSON report. Reports go to the
// system temp folder, never into the project.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

export function runVitest(cwd, args = [], { timeoutMs = 600_000 } = {}) {
  const bin = join(cwd, 'node_modules', 'vitest', 'vitest.mjs')
  if (!existsSync(bin)) return { ran: false, error: 'vitest is not installed' }
  const tmp = mkdtempSync(join(tmpdir(), 'wings-vitest-'))
  const out = join(tmp, 'report.json')
  const res = spawnSync(process.execPath, [bin, 'run', '--reporter=json', `--outputFile=${out}`, ...args], {
    cwd, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0' },
  })
  let report = null
  try {
    report = JSON.parse(readFileSync(out, 'utf8'))
  } catch {
    // vitest stopped before writing a report
  }
  rmSync(tmp, { recursive: true, force: true })
  const tests = []
  for (const f of report?.testResults ?? []) {
    for (const a of f.assertionResults ?? []) {
      tests.push({
        file: relative(cwd, f.name).split('\\').join('/'),
        name: a.fullName ?? a.title,
        status: a.status,
        message: (a.failureMessages ?? []).join('\n').split('\n')[0]?.slice(0, 300) ?? '',
      })
    }
  }
  const output = `${res.stdout ?? ''}\n${res.stderr ?? ''}`
  return {
    ran: Boolean(report),
    exitCode: res.status ?? -1,
    timedOut: res.error?.code === 'ETIMEDOUT',
    files: (report?.testResults ?? []).map((f) => relative(cwd, f.name).split('\\').join('/')),
    tests,
    passed: tests.filter((t) => t.status === 'passed').length,
    failed: tests.filter((t) => t.status === 'failed').length,
    skipped: tests.filter((t) => ['pending', 'skipped', 'todo', 'disabled'].includes(t.status)).length,
    output: output.slice(-6000),
  }
}

export const green = (r) => r.ran && r.exitCode === 0 && r.failed === 0 && r.passed > 0
