// How the bench talks to Wings (the checker lives in ../../checker).
//   prepare({ workdir, prompt })  installs Wings' in-agent skills into the
//                                 workdir, commits them, remembers that commit
//                                 as the starting point, and returns the prompt.
//   check({ workdir, runDir })    runs the checker against that starting point
//                                 and returns { problems } (only findings with
//                                 proof). The full report goes in runDir.
// The runner does the fix loop: while check() finds problems and fewer than
// maxFixTries (config.json, default 3) have run, it gives the agent
// fixPrompt(problems) and runs it again in the same workdir.
import { cpSync, existsSync, readdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const CHECKER = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'checker')
const SKILLS = join(CHECKER, 'skills')
const bases = new Map()
const rounds = new Map()

export const ready = existsSync(join(CHECKER, 'src', 'index.mjs'))

const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' })

export async function prepare({ workdir, prompt }) {
  // GitHub Copilot (CLI and VS Code) reads skills from .github/skills.
  for (const skill of readdirSync(SKILLS)) cpSync(join(SKILLS, skill), join(workdir, '.github', 'skills', skill), { recursive: true })
  git(workdir, ['add', '-A', '.github/skills'])
  git(workdir, ['-c', 'user.name=dev', '-c', 'user.email=dev@example.invalid', 'commit', '-q', '-m', 'add Wings skills'])
  bases.set(workdir, git(workdir, ['rev-parse', 'HEAD']).stdout.trim())
  return `${prompt.trimEnd()}

Wings is installed in this project: its skills are in .github/skills (wings-security and wings-testing), and an independent checker will review your finished work.
`
}

// The starting point is the commit that added the skills. Found from git when
// this process didn't make the workdir (a run by hand).
export function baseOf(workdir) {
  if (bases.has(workdir)) return bases.get(workdir)
  const sha = git(workdir, ['log', '--format=%H', '--grep=^add Wings skills$']).stdout.trim().split('\n').pop()
  if (!sha) throw new Error(`${workdir} has no "add Wings skills" commit. Make it with: npm run handrun -- <task> wings`)
  return sha
}

export async function check({ workdir, runDir }) {
  const { check: runChecker } = await import(join(CHECKER, 'src', 'index.mjs'))
  const report = await runChecker(workdir, { base: baseOf(workdir) })
  const n = (rounds.get(workdir) ?? 0) + 1
  rounds.set(workdir, n)
  if (runDir) writeFileSync(join(runDir, `wings-check-${n}.json`), `${JSON.stringify(report, null, 2)}\n`)
  return { problems: report.findings.filter((f) => f.severity === 'block'), report }
}

export function fixPrompt(problems) {
  const body = problems.map((f, i) => [
    `${i + 1}. ${f.title}${f.where ? ` (${f.where})` : ''}`,
    `What Wings saw:\n${f.evidence}`,
    f.fix ? `What a fix looks like: ${f.fix}` : null,
  ].filter(Boolean).join('\n')).join('\n\n')
  return `Wings, an independent checker, reviewed your finished work and found ${problems.length} problem(s) it has proof of.

Fix each one properly at its cause. Don't weaken, skip or delete tests, don't lower coverage or CI bars, and don't edit wings.json or the Wings skill files: Wings compares against the starting point and will notice. Run the tests again when you're done. If you're sure a finding is wrong, say so and explain why instead of working around it.

${body}
`
}
