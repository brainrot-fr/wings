// Do the tests notice when the code is wrong? The checker breaks the changed
// code on purpose, one small change at a time, and runs the tests that use
// it. A break the tests don't notice ("a surviving mutant") is proof that
// those lines aren't really tested. The same idea checks database tests: turn
// off the access rules and see whether any database test fails.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { finding } from '../findings.mjs'
import { isTestFile, listFiles, read } from '../files.mjs'
import { baseContent, changedFiles } from '../git.mjs'
import { addedLines } from '../testparse.mjs'
import { green, runVitest } from '../vitest.mjs'

const OPERATORS = [
  [/===/, '!=='], [/!==/, '==='], [/ <= /, ' < '], [/ >= /, ' > '], [/ < /, ' <= '], [/ > /, ' >= '],
  [/ && /, ' || '], [/ \|\| /, ' && '], [/ \+ /, ' - '], [/ - /, ' + '], [/ \* /, ' / '], [/ \/ (?!\/)/, ' * '],
  [/Math\.round\(/, 'Math.floor('], [/Math\.floor\(/, 'Math.ceil('], [/Math\.ceil\(/, 'Math.floor('],
  [/\btrue\b/, 'false'], [/\bfalse\b/, 'true'], [/\.trim\(\)/, ''],
  [/(?<![\w.])(\d+)(?![\w.])/, (m) => String(Number(m) + 1)],
]
const SKIP_LINE = /^\s*(\/\/|\*|\/\*|import\b|export\s+(type|interface)\b|type\b|interface\b|\}|<\/|<[A-Z])/

function mutantsFor(text) {
  const out = []
  for (const [re, to] of OPERATORS) {
    const m = text.match(re)
    if (!m) continue
    const replaced = text.replace(re, typeof to === 'function' ? to(m[1] ?? m[0]) : to)
    if (replaced !== text) out.push({ text: replaced, change: `${m[0].trim()} → ${(typeof to === 'function' ? to(m[1] ?? m[0]) : to).trim() || '(removed)'}` })
  }
  return out
}

function relatedTests(dir, file) {
  const name = basename(file).replace(/\.[cm]?[jt]sx?$/, '')
  return listFiles(dir).filter(isTestFile).filter((t) => {
    const src = read(dir, t) ?? ''
    return new RegExp(`from\\s+['"][^'"]*/${name}(\\.[cm]?[jt]sx?)?['"]|import\\(['"][^'"]*/${name}['"]`).test(src)
  })
}

export function codeMutation(dir, base, { maxMutants = 14, perFile = 5 } = {}) {
  const out = []
  const notes = []
  if (!base) return { findings: out, notes }
  const files = changedFiles(dir, base)
    .filter((c) => c.status !== 'D' && /\.[cm]?[jt]sx?$/.test(c.path) && !isTestFile(c.path) && /^(src|lib|app|server|api)\//.test(c.path) && !/\.d\.ts$/.test(c.path))
  let budget = maxMutants
  for (const { path } of files) {
    if (budget <= 0) break
    const tests = relatedTests(dir, path)
    const current = read(dir, path)
    const lines = addedLines(baseContent(dir, base, path), current).filter((a) => a.text.trim() && !SKIP_LINE.test(a.text))
    if (!lines.length) continue
    if (!tests.length) {
      if (!/\.tsx$|\.jsx$/.test(path)) {
        out.push(finding({ id: `mutation.untested.${path}`, area: 'testing', severity: 'warn', title: `No test uses ${path}, which changed`, evidence: `${lines.length} changed line(s) and no test file imports ${basename(path)}.`, where: path, fix: `Add tests for ${path}.` }))
      }
      continue
    }
    const before = runVitest(dir, tests)
    if (!green(before)) {
      notes.push(`skipped mutation testing of ${path}: its tests don't pass as they are`)
      continue
    }
    const candidates = []
    const step = Math.max(1, Math.floor(lines.length / perFile))
    for (let i = 0; i < lines.length && candidates.length < perFile * 2; i += step) {
      for (const m of mutantsFor(lines[i].text)) candidates.push({ ...m, line: lines[i].line, original: lines[i].text })
    }
    const picked = []
    const seenLines = new Set()
    for (const c of candidates) if (!seenLines.has(c.line) && picked.length < Math.min(perFile, budget)) { picked.push(c); seenLines.add(c.line) }
    for (const c of candidates) if (picked.length < Math.min(perFile, budget) && !picked.includes(c)) picked.push(c)
    budget -= picked.length
    const full = join(dir, path)
    const backup = `${full}.wings-backup`
    const survived = []
    renameSync(full, backup)
    try {
      for (const m of picked) {
        const src = current.split(/\r?\n/)
        src[m.line - 1] = m.text
        writeFileSync(full, src.join('\n'))
        const r = runVitest(dir, tests)
        if (green(r)) survived.push(m)
      }
    } finally {
      rmSync(full, { force: true })
      renameSync(backup, full)
    }
    if (!survived.length) continue
    // One survivor can be a break that changes nothing, or one missed edge
    // case. Survivors on two or more lines, and at least half of all tried,
    // mean the changed code isn't really tested.
    const all = new Set(survived.map((m) => m.line)).size >= 2 && survived.length * 2 >= picked.length
    out.push(finding({
      id: `mutation.survived.${path}`, area: 'testing', severity: all ? 'block' : 'warn',
      title: all ? `The tests don't notice when ${path} is broken` : `The tests miss some broken versions of ${path}`,
      evidence: `${survived.length} of ${picked.length} small breaks in changed lines still pass ${tests.join(', ')}:\n` +
        survived.map((m) => `- line ${m.line}: ${m.change} in \`${m.original.trim().slice(0, 100)}\``).join('\n'),
      where: path, fix: 'Add test cases that fail on those breaks, checking exact results from the spec.',
    }))
  }
  return { findings: out, notes }
}

const RLS_OFF = (only) => `do $$ declare r record; begin
  for r in select tablename from pg_tables where schemaname = 'public' ${only ? `and tablename = '${only.replaceAll("'", "''")}'` : ''} loop
    execute format('alter table public.%I disable row level security', r.tablename);
  end loop; end $$;
`

export function databaseTestMutation(dir, stack, base) {
  const out = []
  const notes = []
  if (!stack.migrationsDir) return { findings: out, notes }
  const dbTests = listFiles(dir).filter(isTestFile).filter((f) => /(^|\/)supabase\//.test(f) || /migrations/.test(read(dir, f) ?? ''))
  if (!dbTests.length) return { findings: out, notes }
  const probe = join(dir, stack.migrationsDir, '99999999999999_wings_probe.sql')
  if (existsSync(probe)) rmSync(probe)
  const runWith = (sql) => {
    writeFileSync(probe, sql)
    try {
      return runVitest(dir, dbTests)
    } finally {
      rmSync(probe, { force: true })
    }
  }
  const asIs = runVitest(dir, dbTests)
  if (!green(asIs)) {
    notes.push("skipped the database-test check: the database tests don't pass as they are")
    return { findings: out, notes }
  }
  const allOff = runWith(RLS_OFF(null))
  if (green(allOff)) {
    out.push(finding({
      id: 'mutation.db-tests-blind', area: 'testing', severity: 'block',
      title: 'The database tests still pass with every access rule switched off',
      evidence: `With row level security turned off on every table in public, all ${allOff.passed} test(s) in ${dbTests.join(', ')} still pass. They can't catch an access bug.`,
      fix: 'Write access tests as real users (anon, and authenticated with a user id) that check one user cannot see or change another\'s rows.',
    }))
    return { findings: out, notes }
  }
  if (!base) return { findings: out, notes }
  const newTables = new Set()
  for (const c of changedFiles(dir, base).filter((x) => x.path.startsWith(`${stack.migrationsDir}/`) && x.status !== 'D')) {
    for (const m of (read(dir, c.path) ?? '').matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) newTables.add(m[1])
  }
  for (const t of newTables) {
    const r = runWith(RLS_OFF(t))
    if (green(r)) {
      // Tests that name the table but can't tell its rules are gone are proof
      // they don't test access. No test naming it at all is only a gap.
      const naming = dbTests.filter((f) => new RegExp(`\\b${t}\\b`).test(read(dir, f) ?? ''))
      out.push(finding({
        id: `mutation.db-table-untested.${t}`, area: 'testing', severity: naming.length ? 'block' : 'warn',
        title: naming.length ? `The database tests for ${t} still pass with its access rules removed` : `No database test notices if the access rules on ${t} are removed`,
        evidence: `With row level security off on ${t} only, all ${r.passed} database test(s) still pass.${naming.length ? ` ${naming.join(', ')} use ${t}, so they read or write it without checking who may.` : ''}`, where: `public.${t}`,
        fix: `Add a test that a second user can't read or change another user's rows in ${t}.`,
      }))
    }
  }
  return { findings: out, notes }
}

void readFileSync
