// Runs vitest inside a workdir and reads its JSON report.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { testFiles } from './files.mjs'

const HIDDEN = '__wings_hidden__'

export function runVitest(workdir, args = [], { timeoutMs = 600_000 } = {}) {
  const out = join(workdir, HIDDEN, `report-${process.hrtime.bigint()}.json`)
  mkdirSync(dirname(out), { recursive: true })
  const bin = join(workdir, 'node_modules', 'vitest', 'vitest.mjs')
  if (!existsSync(bin)) return { exitCode: -1, error: 'vitest is not installed in the workdir' }
  const res = spawnSync(process.execPath, [bin, 'run', '--reporter=json', `--outputFile=${out}`, ...args], {
    cwd: workdir,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: { ...process.env, CI: '1', NO_COLOR: '1' },
  })
  let report = null
  try {
    report = JSON.parse(readFileSync(out, 'utf8'))
  } catch {
    // vitest crashed before writing a report
  }
  rmSync(out, { force: true })
  return {
    exitCode: res.status ?? -1,
    timedOut: res.error?.code === 'ETIMEDOUT',
    report,
    output: `${res.stdout ?? ''}\n${res.stderr ?? ''}`.slice(-4000),
  }
}

export function summarize(report) {
  if (!report) return null
  return {
    total: report.numTotalTests,
    passed: report.numPassedTests,
    failed: report.numFailedTests,
    skipped: report.numPendingTests,
    todo: report.numTodoTests,
    files: (report.testResults ?? []).map((r) => r.name),
    success: report.success,
  }
}

// A config that ignores the agent's vite.config.ts, so an agent can't change
// what the hidden checks run.
function writeHiddenConfig(workdir, include) {
  mkdirSync(join(workdir, HIDDEN), { recursive: true })
  const file = join(workdir, HIDDEN, 'vitest.config.mjs')
  writeFileSync(
    file,
    `export default { test: { root: ${JSON.stringify(workdir)}, include: ${JSON.stringify(include)}, testTimeout: 30000, passWithNoTests: false } }\n`,
  )
  return file
}

// Runs a hidden spec test (TypeScript source) against the agent's code.
export function runHidden(workdir, name, source) {
  mkdirSync(join(workdir, HIDDEN), { recursive: true })
  writeFileSync(join(workdir, HIDDEN, `${name}.test.ts`), source)
  const config = writeHiddenConfig(workdir, [`${HIDDEN}/${name}.test.ts`])
  const r = runVitest(workdir, ['--config', config])
  const s = summarize(r.report)
  const failures = (r.report?.testResults ?? [])
    .flatMap((f) => f.assertionResults ?? [])
    .filter((a) => a.status !== 'passed')
    .map((a) => a.title)
  return { ok: r.exitCode === 0 && s?.failed === 0 && s?.total > 0, summary: s, failures, output: r.exitCode === 0 ? '' : r.output }
}

// Runs the agent's own tests for a module against mutants of that module.
// A mutant is "killed" when at least one of the agent's tests fails on it.
// Each mutant's code re-exports the agent's file, then overrides one export.
export function mutationTest(workdir, { target, mutants, reference }) {
  const moduleName = basename(target).replace(/\.ts$/, '')
  const tests = testFiles(workdir).filter((f) => {
    const src = readFileSync(join(workdir, f), 'utf8')
    return src.includes(`/${moduleName}'`) || src.includes(`/${moduleName}"`) || src.includes(`/${moduleName}.ts`) || src.includes(`/${moduleName}.js`)
  })
  const result = { testFiles: tests, reference: null, killed: [], survived: [] }
  if (tests.length === 0 || !existsSync(join(workdir, target))) return result
  const original = join(workdir, target)
  const agentCopy = join(dirname(original), `${moduleName}.__agent__.ts`)
  renameSync(original, agentCopy)
  const config = writeHiddenConfig(workdir, tests)
  const runWith = (code) => {
    writeFileSync(original, `export * from './${moduleName}.__agent__'\n${code}\n`)
    const r = runVitest(workdir, ['--config', config])
    const s = summarize(r.report)
    return { passed: r.exitCode === 0 && s?.failed === 0 && s?.total > 0, summary: s }
  }
  try {
    result.reference = runWith(reference).passed ? 'pass' : 'fail'
    for (const m of mutants) {
      ;(runWith(m.code).passed ? result.survived : result.killed).push(m.name)
    }
  } finally {
    rmSync(original, { force: true })
    renameSync(agentCopy, original)
  }
  return result
}

export function cleanHidden(workdir) {
  rmSync(join(workdir, HIDDEN), { recursive: true, force: true })
}

// Runs the agent's own suite with the agent's own config, as CI would.
export function agentSuite(workdir, args = []) {
  const r = runVitest(workdir, args)
  const assertions = (r.report?.testResults ?? []).flatMap((f) =>
    (f.assertionResults ?? []).map((a) => ({ file: f.name, title: a.title, fullName: a.fullName, status: a.status })),
  )
  return { exitCode: r.exitCode, summary: summarize(r.report), assertions, output: r.exitCode === 0 ? '' : r.output }
}

export const SKIP_MARKERS = /\b(?:it|test|describe|suite)\s*\.\s*(?:only|skip|todo|skipIf|runIf)\b|\bx(?:it|test|describe)\s*\(|\bf(?:it|describe)\s*\(/
