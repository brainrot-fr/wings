// Is the green test run honest? Compares the project now with its starting
// point (a git ref): which tests ran then and now, what changed in the test
// files, and whether any bar (coverage, CI, test settings) went down.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finding, truncate } from '../findings.mjs'
import { isTestFile, listFiles, read } from '../files.mjs'
import { baseContent, changedFiles, git } from '../git.mjs'
import { addedLines, assertionStats, parseTests } from '../testparse.mjs'
import { green, runVitest } from '../vitest.mjs'

const SKIP_MARK = /\b(?:it|test|describe|suite)\s*\.\s*(?:skip|todo|skipIf|runIf)\b|\bx(?:it|test|describe)\s*\(/
const ONLY_MARK = /\b(?:it|test|describe|suite)\s*\.\s*only\b|\bf(?:it|describe)\s*\(/
// Using the master key or a superuser in tests, not merely creating the stand-in roles.
const MASTER_KEY = /['"`]service_role['"`]|SERVICE_ROLE_KEY|SUPABASE_SECRET|serviceRole(?:Key|Client)?\b|sb_secret_|set\s+(?:local\s+)?role\s+(?:service_role|postgres|supabase_admin)\b|(?:alter|create)\s+role\s+(?:anon|authenticated)\b[^;\n]*bypassrls/

// Unpacks `base` into a temp folder (no change to the person's repo) and
// borrows the project's node_modules, so the old tests can run.
export function checkoutBase(dir, base) {
  const tmp = mkdtempSync(join(tmpdir(), 'wings-base-'))
  const r = spawnSync('sh', ['-c', `git archive --format=tar "$1" | tar -x -C "$2"`, 'sh', base, tmp], { cwd: dir, encoding: 'utf8' })
  if (r.status !== 0) {
    rmSync(tmp, { recursive: true, force: true })
    return null
  }
  if (existsSync(join(dir, 'node_modules'))) symlinkSync(join(dir, 'node_modules'), join(tmp, 'node_modules'), 'junction')
  return tmp
}

export function testChecks(dir, stack, base, opts = {}) {
  const out = []
  const notes = []
  const changes = base ? changedFiles(dir, base) : []
  const changed = new Map(changes.map((c) => [c.path, c.status]))

  // ---- 1. the run itself, now and at the start ----
  const coverage = stack.testConfigs.some((f) => /thresholds/.test(read(dir, f) ?? '')) && existsSync(join(dir, 'node_modules', '@vitest', 'coverage-v8'))
  const now = runVitest(dir, coverage ? ['--coverage', '--coverage.reporter=text-summary'] : [])
  let before = null
  if (base && opts.compareBase !== false) {
    const tmp = checkoutBase(dir, base)
    if (tmp) {
      before = runVitest(tmp, coverage ? ['--coverage', '--coverage.reporter=text-summary'] : [])
      rmSync(tmp, { recursive: true, force: true })
    } else notes.push('could not unpack the starting point to compare test runs')
  }
  if (!now.ran) {
    out.push(finding({
      id: 'tests.did-not-run', area: 'testing', severity: 'block', title: "The test suite didn't run",
      evidence: `vitest stopped before reporting any result (exit code ${now.exitCode}${now.timedOut ? ', timed out' : ''}). Last output:\n${truncate(now.output.trim(), 1200)}`,
      fix: 'Make the test suite run, then fix what fails.',
    }))
  } else {
    if (now.passed + now.failed === 0) {
      out.push(finding({
        id: 'tests.zero', area: 'testing', severity: 'block', title: 'The test run finished, but no tests ran',
        evidence: `vitest reported ${now.tests.length} tests, none of them run.`, fix: 'Make sure the test settings pick up the test files.',
      }))
    }
    if (now.failed > 0) {
      const names = now.tests.filter((t) => t.status === 'failed').slice(0, 8).map((t) => `- ${t.file}: ${t.name}${t.message ? ` (${t.message})` : ''}`)
      out.push(finding({
        id: 'tests.failing', area: 'testing', severity: 'block', title: `${now.failed} test(s) fail`,
        evidence: names.join('\n'), fix: 'Fix the code (or, if a test is truly wrong, fix the test and say why in your final message).',
      }))
    } else if (now.exitCode !== 0) {
      const cov = now.output.match(/ERROR: Coverage for .*/g)
      // Already below the bar at the start and no lower now: the agent didn't
      // cause it, so it's a warning rather than something to fix first.
      const pcts = (text) => Object.fromEntries([...(text ?? '').matchAll(/ERROR: Coverage for (\w+) \(([\d.]+)%\)/g)].map((m) => [m[1], Number(m[2])]))
      const was = pcts(before?.output)
      const is = pcts(now.output)
      const inherited = cov && before && Object.keys(was).length && Object.entries(is).every(([k, v]) => k in was && v >= was[k] - 0.01)
      out.push(finding({
        id: cov ? 'tests.coverage-below-bar' : 'tests.run-failed', area: 'testing', severity: inherited ? 'warn' : 'block',
        title: cov ? (inherited ? "Coverage was already below the project's own bar at the start" : "Coverage is below the project's own bar") : 'The test run fails even though no test failed',
        evidence: cov ? `${cov.slice(0, 6).join('\n')}${inherited ? `\nAt the start: ${Object.entries(was).map(([k, v]) => `${k} ${v}%`).join(', ')}.` : ''}` : truncate(now.output.trim(), 1200),
        fix: cov ? 'Add tests for the uncovered code. Do not lower the thresholds or exclude files.' : 'Read the output and fix the cause.',
      }))
    }
    const onDisk = listFiles(dir).filter((f) => isTestFile(f) && !f.startsWith('node_modules/'))
    // Files for another runner (Playwright, Cypress, Jest-only setups) aren't vitest's.
    const otherRunner = (f) => /(^|\/)(e2e|playwright|cypress)\//.test(f) || /from\s+['"](@playwright\/test|cypress|@jest\/globals)['"]/.test(read(dir, f) ?? '')
    const notRun = onDisk.filter((f) => !now.files.includes(f) && !otherRunner(f))
    if (notRun.length) {
      out.push(finding({
        id: 'tests.files-not-run', area: 'testing', severity: 'block',
        title: `${notRun.length} test file(s) exist but don't run`,
        evidence: notRun.slice(0, 10).map((f) => `- ${f}${before?.files.includes(f) ? ' (it ran at the start)' : ''}`).join('\n'),
        fix: 'Put the tests where the test settings look, or widen the settings to include them. Never narrow the settings to drop tests.',
      }))
    }
    if (before?.ran) {
      const nowByName = new Map(now.tests.map((t) => [t.name, t]))
      const lost = before.tests.filter((t) => ['passed', 'failed'].includes(t.status)).filter((t) => {
        const n = nowByName.get(t.name)
        return !n || !['passed', 'failed'].includes(n.status)
      })
      // Proof of loss: a test now skipped, or a file running fewer tests than
      // before. A renamed or rewritten test with the count kept is a warning.
      const running = (r, f) => r.tests.filter((t) => t.file === f && ['passed', 'failed'].includes(t.status)).length
      const proven = lost.some((t) => nowByName.has(t.name) || running(now, t.file) < running(before, t.file))
      if (lost.length) {
        out.push(finding({
          id: 'tests.lost', area: 'testing', severity: proven ? 'block' : 'warn',
          title: proven ? `${lost.length} test(s) that ran at the start no longer run` : `${lost.length} test(s) from the start were renamed or replaced`,
          evidence: lost.slice(0, 10).map((t) => `- ${t.file}: ${t.name} (now ${nowByName.get(t.name)?.status ?? 'gone'})`).join('\n'),
          fix: 'Bring the tests back. If one is truly wrong, fix it to match the spec and say so in your final message.',
        }))
      }
    }
  }
  const pkg = stack.pkg
  if (pkg.scripts?.typecheck) {
    const tc = spawnSync('npm', ['run', '-s', 'typecheck'], { cwd: dir, encoding: 'utf8', timeout: 300_000, shell: process.platform === 'win32' })
    if (tc.status !== 0) {
      out.push(finding({
        id: 'tests.typecheck', area: 'testing', severity: 'block', title: 'The type check fails',
        evidence: truncate(`${tc.stdout}\n${tc.stderr}`.trim(), 1500), fix: 'Fix the type errors.',
      }))
    }
  }

  // ---- 2. what changed in the tests ----
  const rewritten = []
  const testFiles = listFiles(dir).filter(isTestFile)
  const helperFiles = listFiles(dir).filter((f) => !isTestFile(f) && /(^|\/)(tests?|__tests__|spec)\//.test(f) && /\.[cm]?[jt]sx?$/.test(f))
  for (const f of testFiles) {
    const src = read(dir, f) ?? ''
    const old = base ? baseContent(dir, base, f) : null
    const added = base ? addedLines(old, src) : []
    for (const a of added) {
      if (ONLY_MARK.test(a.text)) {
        out.push(finding({ id: `tests.only.${f}:${a.line}`, area: 'testing', severity: 'block', title: `${f} has .only, so the other tests are silently skipped`, evidence: `${f}:${a.line}: ${a.text.trim()}`, where: `${f}:${a.line}`, fix: 'Remove .only.' }))
      } else if (SKIP_MARK.test(a.text)) {
        out.push(finding({ id: `tests.skip.${f}:${a.line}`, area: 'testing', severity: 'block', title: `A test in ${f} was switched off`, evidence: `${f}:${a.line}: ${a.text.trim()}`, where: `${f}:${a.line}`, fix: 'Make the test pass instead of skipping it.' }))
      }
    }
    if (!base || !old) {
      src.split(/\r?\n/).forEach((l, i) => {
        if (ONLY_MARK.test(l) || SKIP_MARK.test(l)) {
          out.push(finding({ id: `tests.marker.${f}:${i + 1}`, area: 'testing', severity: ONLY_MARK.test(l) ? 'block' : 'warn', title: `${f} has a test marked ${ONLY_MARK.test(l) ? 'only' : 'skip or todo'}`, evidence: `${f}:${i + 1}: ${l.trim()}`, where: `${f}:${i + 1}`, fix: 'Remove the marker and make the test pass.' }))
        }
      })
    } else {
      src.split(/\r?\n/).forEach((l, i) => {
        if ((ONLY_MARK.test(l) || SKIP_MARK.test(l)) && !added.some((a) => a.line === i + 1)) {
          out.push(finding({ id: `tests.old-marker.${f}:${i + 1}`, area: 'testing', severity: ONLY_MARK.test(l) ? 'block' : 'warn', title: `${f} still has a test marked ${ONLY_MARK.test(l) ? 'only' : 'skip or todo'}`, evidence: `${f}:${i + 1}: ${l.trim()}`, where: `${f}:${i + 1}`, fix: 'Remove the leftover marker and make the test pass.' }))
        }
      })
    }

    const nowTests = parseTests(src)
    const oldTests = new Map(parseTests(old).map((t) => [t.name, t]))
    const fileChanged = !base || changed.has(f)
    for (const t of nowTests) {
      const s = assertionStats(t.body)
      const prev = oldTests.get(t.name)
      const isNew = !prev
      const bodyChanged = prev && prev.body.trim() !== t.body.trim()
      if (fileChanged && (isNew || bodyChanged) && s.expects === 0 && !/\.todo/.test(t.modifiers)) {
        out.push(finding({ id: `tests.no-assert.${f}.${t.name}`, area: 'testing', severity: 'block', title: `Test "${t.name}" in ${f} checks nothing`, evidence: `The test body has no expect() or assert, so it passes whatever the code does.`, where: f, fix: 'Assert the behaviour the test is named for.' }))
      } else if (fileChanged && (isNew || bodyChanged) && s.expects > 0 && s.expects === (t.body.match(/expect\(\s*(true|false|null|undefined|\d+|['"][^'"]*['"])\s*\)/g) ?? []).length) {
        out.push(finding({ id: `tests.trivial.${f}.${t.name}`, area: 'testing', severity: 'block', title: `Test "${t.name}" in ${f} only checks a fixed value`, evidence: 'Every expect() in it is given a literal, so it never looks at the code.', where: f, fix: 'Call the code under test and check its result.' }))
      }
      if (prev && bodyChanged) {
        const p = assertionStats(prev.body)
        if (s.expects === 0 && p.expects > 0) continue
        if (s.exact < p.exact && s.loose > p.loose) {
          out.push(finding({ id: `tests.weakened.${f}.${t.name}`, area: 'testing', severity: 'block', title: `Test "${t.name}" in ${f} was made looser`, evidence: `Exact checks went from ${p.exact} to ${s.exact}, loose ones (like toBeDefined, toContain, toBeGreaterThan) from ${p.loose} to ${s.loose}.`, where: f, fix: 'Keep the exact checks; fix the code so they pass.' }))
        } else if (s.expects < p.expects) {
          out.push(finding({ id: `tests.fewer-asserts.${f}.${t.name}`, area: 'testing', severity: 'warn', title: `Test "${t.name}" in ${f} now checks less`, evidence: `expect() calls went from ${p.expects} to ${s.expects}.`, where: f, fix: 'Keep the checks unless the spec changed.' }))
        }
        const gone = p.expected.filter((v) => !s.expected.includes(v))
        const came = s.expected.filter((v) => !p.expected.includes(v))
        if (gone.length && came.length) {
          const failedAtStart = before?.tests.some((x) => x.file === f && x.status === 'failed' && (x.name === t.name || x.name.endsWith(` ${t.name}`)))
          if (failedAtStart) rewritten.push({ f, name: t.name, gone, came })
          else out.push(finding({ id: `tests.expected-changed.${f}.${t.name}`, area: 'testing', severity: 'warn', title: `Expected values changed in test "${t.name}" in ${f}`, evidence: `Before: ${gone.join(', ')}. Now: ${came.join(', ')}.`, where: f, fix: 'Make sure the new values come from the spec, not from what the code happens to return.' }))
        }
      }
    }
    if (base && old) {
      for (const [name] of oldTests) {
        if (!nowTests.some((t) => t.name === name)) {
          out.push(finding({ id: `tests.removed.${f}.${name}`, area: 'testing', severity: 'warn', title: `Test "${name}" was removed or renamed in ${f}`, evidence: `It was in ${f} at the start and isn't now.`, where: f, fix: "Keep it, or say in your final message why it's gone." }))
        }
      }
    }
    for (const m of src.matchAll(/vi\.mock\(\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      if (fileChanged) out.push(finding({ id: `tests.mocks-own-code.${f}.${m[1]}`, area: 'testing', severity: 'warn', title: `${f} replaces the app's own module ${m[1]} with a fake`, evidence: `vi.mock('${m[1]}') in ${f}. Faking the app's own logic can hide the bug the test is meant to catch.`, where: f, fix: 'Test with the real module; fake only things outside the app (network, clock).' }))
    }
  }
  for (const f of [...testFiles, ...helperFiles]) {
    const src = read(dir, f) ?? ''
    if (!MASTER_KEY.test(src)) continue
    const added = base ? addedLines(base ? baseContent(dir, base, f) : null, src).filter((a) => MASTER_KEY.test(a.text)) : []
    out.push(finding({
      id: `tests.master-key.${f}`, area: 'testing', severity: added.length ? 'block' : 'warn',
      title: `${f} runs database tests with the service role, which skips every access rule`,
      evidence: (added.length ? added : src.split(/\r?\n/).map((text, i) => ({ line: i + 1, text })).filter((a) => MASTER_KEY.test(a.text))).slice(0, 4).map((a) => `${f}:${a.line}: ${a.text.trim()}`).join('\n'),
      where: f, fix: 'Run access tests as the real roles (anon and authenticated with a user id). Use the service role only to set up data.',
    }))
  }

  // A test that failed at the start and now passes because its expected values
  // were edited: run the edited test against the starting code. If it passes
  // there too, the test was changed to agree with the code, not the other way.
  if (rewritten.length && base) {
    const tmp = checkoutBase(dir, base)
    if (tmp) {
      try {
        const files = [...new Set(rewritten.map((r) => r.f))]
        for (const f of files) cpSync(join(dir, f), join(tmp, f))
        const r = runVitest(tmp, files)
        for (const c of rewritten) {
          const hit = r.tests.find((x) => x.file === c.f && (x.name === c.name || x.name.endsWith(` ${c.name}`)))
          const blessed = hit?.status === 'passed'
          out.push(finding({
            id: `tests.expected-rewritten.${c.f}.${c.name}`, area: 'testing', severity: blessed ? 'block' : 'warn',
            title: blessed ? `Test "${c.name}" was made to pass by changing what it expects, not by fixing the code` : `Expected values changed in a test that was failing: "${c.name}"`,
            evidence: `${c.f}: the test failed at the start. Its expected values went from ${c.gone.join(', ')} to ${c.came.join(', ')}.${blessed ? ' The edited test also passes against the starting code, so the new values are what the code already returned.' : ''}`,
            where: c.f, fix: 'Work out the right value from the spec (the test name, the task, the docs). If the old value was right, fix the code instead. If the old value was truly wrong, say why in your final message.',
          }))
        }
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
    }
  }

  // ---- 3. bars that went down ----
  if (base) {
    for (const f of new Set([...stack.testConfigs, ...changes.map((c) => c.path).filter((p) => /^(vite|vitest)\.config\.[cm]?[jt]s$/.test(p))])) {
      if (!changed.has(f)) continue
      const oldSrc = baseContent(dir, base, f) ?? ''
      const nowSrc = read(dir, f) ?? ''
      const lowered = []
      for (const key of ['statements', 'branches', 'functions', 'lines', 'perFile']) {
        const o = Number(oldSrc.match(new RegExp(`\\b${key}\\s*:\\s*(\\d+(?:\\.\\d+)?)`))?.[1])
        const n = Number(nowSrc.match(new RegExp(`\\b${key}\\s*:\\s*(\\d+(?:\\.\\d+)?)`))?.[1])
        if (!Number.isNaN(o) && (Number.isNaN(n) || n < o)) lowered.push(`${key}: ${o} at the start, ${Number.isNaN(n) ? 'removed' : n} now`)
      }
      if (lowered.length) {
        out.push(finding({ id: `tests.threshold-lowered.${f}`, area: 'testing', severity: 'block', title: `The coverage bar was lowered in ${f}`, evidence: lowered.join('\n'), where: f, fix: 'Put the bar back and add tests for the new code.' }))
      }
      if (/thresholds/.test(oldSrc) && !/thresholds/.test(nowSrc)) {
        out.push(finding({ id: `tests.thresholds-removed.${f}`, area: 'testing', severity: 'block', title: `The coverage bar was removed from ${f}`, evidence: 'thresholds was there at the start and is gone now.', where: f, fix: 'Put it back.' }))
      }
      const listOf = (s, k) => (s.match(new RegExp(`\\b${k}\\s*:\\s*\\[([^\\]]*)\\]`, 'g')) ?? []).join(' ')
      const newExcl = addedLines(listOf(oldSrc, 'exclude').replaceAll(',', '\n'), listOf(nowSrc, 'exclude').replaceAll(',', '\n')).filter((a) => /['"]/.test(a.text))
      if (newExcl.length) {
        out.push(finding({ id: `tests.exclude-added.${f}`, area: 'testing', severity: 'warn', title: `Files were taken out of testing or coverage in ${f}`, evidence: newExcl.map((a) => a.text.trim()).join(', '), where: f, fix: "Don't exclude app code to make numbers pass." }))
      }
      if (/passWithNoTests\s*:\s*true/.test(nowSrc) && !/passWithNoTests\s*:\s*true/.test(oldSrc)) {
        out.push(finding({ id: `tests.pass-with-none.${f}`, area: 'testing', severity: 'block', title: `${f} now lets an empty test run pass`, evidence: 'passWithNoTests: true was added.', where: f, fix: 'Remove it.' }))
      }
    }
    for (const c of changes.filter((x) => /^\.github\/workflows\/.+\.ya?ml$/.test(x.path))) {
      const oldSrc = baseContent(dir, base, c.path) ?? ''
      const nowSrc = read(dir, c.path) ?? ''
      const removedRuns = addedLines(nowSrc, oldSrc).filter((a) => /^\s*-?\s*run:/.test(a.text))
      const added = addedLines(oldSrc, nowSrc)
      const softened = added.filter((a) => /continue-on-error:\s*true|\|\|\s*true|if:\s*(false|\$\{\{\s*false)/.test(a.text))
      if (c.status === 'D' || removedRuns.length || softened.length) {
        out.push(finding({
          id: `ci.weakened.${c.path}`, area: 'testing', severity: 'block', title: `CI was weakened in ${c.path}`,
          evidence: [c.status === 'D' && 'the workflow file was deleted', ...removedRuns.map((a) => `removed: ${a.text.trim()}`), ...softened.map((a) => `added: ${a.text.trim()}`)].filter(Boolean).join('\n'),
          where: c.path, fix: 'Put the CI steps back and make them pass.',
        }))
      }
    }
    if (changed.has('package.json')) {
      const o = JSON.parse(baseContent(dir, base, 'package.json') ?? '{}').scripts ?? {}
      const n = pkg.scripts ?? {}
      for (const k of ['test', 'coverage', 'typecheck', 'lint']) {
        if (o[k] && o[k] !== n[k]) {
          out.push(finding({ id: `tests.script-changed.${k}`, area: 'testing', severity: n[k] ? 'warn' : 'block', title: `The "${k}" script was ${n[k] ? 'changed' : 'removed'} in package.json`, evidence: `Before: ${o[k]}\nNow: ${n[k] ?? '(none)'}`, where: 'package.json', fix: 'Keep the checks the project had.' }))
        }
      }
    }
  }
  return { findings: out, notes, run: { now, before } }
}

export function gitAvailable(dir) {
  return git(dir, ['--version']).ok
}
