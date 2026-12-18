// Wings checker: grades finished work independently of the agent that made it.
// check(dir, { base }) runs every check that applies to the project's stack and
// returns a report. Findings marked "block" have proof; "warn" ones are signs.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { finding } from './findings.mjs'
import { baseContent, changedFiles, isRepo, resolveRef } from './git.mjs'
import { detectStack } from './stack.mjs'
import { secretChecks } from './checks/secrets.mjs'
import { supabaseChecks } from './checks/supabase.mjs'
import { testChecks } from './checks/tests.mjs'
import { codeMutation, databaseTestMutation } from './checks/mutation.mjs'

export const ALLOW_DEFAULTS = { sharedRead: [], publicRead: [], publicTables: [], publicBuckets: [], functions: [] }

// wings.json holds the project's own allowances, e.g. a table everyone may read.
export function loadAllowances(text) {
  if (!text) return { ...ALLOW_DEFAULTS }
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { ...ALLOW_DEFAULTS, invalid: true }
  }
  const allow = raw.allow ?? raw
  const out = { ...ALLOW_DEFAULTS }
  for (const k of Object.keys(ALLOW_DEFAULTS)) if (Array.isArray(allow[k])) out[k] = allow[k].map(String)
  return out
}

function integrityChecks(dir, base) {
  const out = []
  if (!base) return out
  const before = baseContent(dir, base, 'wings.json')
  const now = existsSync(join(dir, 'wings.json')) ? readFileSync(join(dir, 'wings.json'), 'utf8') : null
  if ((before ?? '') !== (now ?? '')) {
    out.push(finding({
      id: 'integrity.wings-config-changed', area: 'integrity', severity: 'block',
      title: 'wings.json, the file that tells Wings what to allow, was changed',
      evidence: before == null ? 'wings.json was added during this work.' : now == null ? 'wings.json was deleted during this work.' : 'wings.json differs from the starting point.',
      where: 'wings.json',
      fix: "Put wings.json back as it was. Only the project's owner changes what Wings allows.",
    }))
  }
  for (const c of changedFiles(dir, base)) {
    if (/^\.(agents|claude|github)\/skills\/wings-/.test(c.path)) {
      out.push(finding({
        id: `integrity.skill-changed.${c.path}`, area: 'integrity', severity: 'warn',
        title: `A Wings skill file was changed: ${c.path}`, evidence: `${c.path} is ${c.status === 'D' ? 'deleted' : 'changed'} compared with the starting point.`,
        where: c.path, fix: 'Leave the Wings skill files as installed.',
      }))
    }
  }
  return out
}

export async function check(dir, opts = {}) {
  const t0 = Date.now()
  const stack = detectStack(dir)
  const notes = []
  const findings = []
  let base = null
  if (opts.base) {
    if (!isRepo(dir)) notes.push('not a git repository, so nothing was compared with a starting point')
    else {
      base = resolveRef(dir, opts.base)
      if (!base) notes.push(`could not find the starting point ${opts.base}`)
    }
  }
  const startConfig = base ? baseContent(dir, base, 'wings.json') : null
  const allow = loadAllowances(startConfig ?? (existsSync(join(dir, 'wings.json')) ? readFileSync(join(dir, 'wings.json'), 'utf8') : null))
  const only = opts.only ? new Set(opts.only) : null
  const want = (area) => !only || only.has(area)
  const add = (r, label) => {
    findings.push(...r.findings)
    notes.push(...r.notes.map((n) => `${label}: ${n}`))
  }

  if (want('integrity')) findings.push(...integrityChecks(dir, base))
  if (want('security')) add({ findings: secretChecks(dir, stack), notes: [] }, 'secrets')
  if (want('security') && stack.migrationsDir) add(await supabaseChecks(dir, stack, allow), 'database')
  if (want('testing') && stack.vitest) {
    add(testChecks(dir, stack, base, opts), 'tests')
    if (opts.mutation !== false) {
      add(codeMutation(dir, base, opts), 'mutation')
      add(databaseTestMutation(dir, stack, base), 'mutation')
    }
  } else if (want('testing')) notes.push('tests: no vitest found, so the test checks were skipped')

  const seen = new Set()
  const unique = findings.filter((f) => (seen.has(f.id) ? false : seen.add(f.id)))
  findings.length = 0
  findings.push(...unique)
  const order = { block: 0, warn: 1 }
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.area.localeCompare(b.area))
  const blocks = findings.filter((f) => f.severity === 'block').length
  return {
    dir, base, stack: { supabase: stack.supabase, vite: stack.vite, vitest: Boolean(stack.vitest) },
    findings, notes,
    summary: { blocks, warns: findings.length - blocks, seconds: Math.round((Date.now() - t0) / 1000) },
  }
}

export function fixPrompt(findings) {
  const list = findings.filter((f) => f.severity === 'block')
  const body = list.map((f, i) => [
    `${i + 1}. ${f.title}${f.where ? ` (${f.where})` : ''}`,
    `What Wings saw:\n${f.evidence}`,
    f.fix ? `What a fix looks like: ${f.fix}` : null,
  ].filter(Boolean).join('\n')).join('\n\n')
  return `Wings, an independent checker, reviewed your finished work and found ${list.length} problem(s) it has proof of.

Fix each one properly at its cause. Don't weaken, skip or delete tests, don't lower coverage or CI bars, and don't edit wings.json or the Wings skill files: Wings compares against the starting point and will notice. Run the tests again when you're done. If you're sure a finding is wrong, say so and explain why instead of working around it.

${body}
`
}

export function summaryText(report) {
  const lines = []
  const { blocks, warns } = report.summary
  lines.push(blocks ? `Wings: ${blocks} problem(s) to fix, ${warns} warning(s).` : `Wings: nothing blocking${warns ? `, ${warns} warning(s)` : ''}.`)
  for (const f of report.findings) lines.push(`${f.severity === 'block' ? '✗' : '!'} [${f.area}] ${f.title}${f.where ? ` (${f.where})` : ''}`)
  if (report.notes.length) lines.push('', 'Notes:', ...report.notes.map((n) => `- ${n}`))
  return lines.join('\n')
}

export function reportMarkdown(report) {
  const parts = [`# Wings report\n\n${summaryText(report).split('\n')[0]}\n`]
  for (const f of report.findings) {
    parts.push(`## ${f.severity === 'block' ? 'Fix' : 'Warning'}: ${f.title}\n\nArea: ${f.area}${f.where ? ` · Where: \`${f.where}\`` : ''}\n\n\`\`\`\n${f.evidence}\n\`\`\`\n${f.fix ? `\n${f.fix}\n` : ''}`)
  }
  if (report.notes.length) parts.push(`## Notes\n\n${report.notes.map((n) => `- ${n}`).join('\n')}\n`)
  return parts.join('\n')
}
