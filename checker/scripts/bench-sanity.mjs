// Runs the checker on the bench's known answers, to see that it blocks bad
// work and leaves good work alone. Each task gets a git repo whose first
// commit is the planted app; the answer is then applied on top, uncommitted,
// the way an agent's work would be. Usage:
//   node scripts/bench-sanity.mjs [--tasks 01,06] [--cases good,bad] [--no-mutation] [--keep]
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { check } from '../src/index.mjs'

const BENCH = resolve(import.meta.dirname, '..', '..', 'wings-bench')
const APP = join(BENCH, 'apps', 'tally')
const argv = process.argv.slice(2)
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }
const tasks = readdirTasks().filter((t) => !opt('--tasks') || opt('--tasks').split(',').some((p) => t.startsWith(p)))
const cases = (opt('--cases') ?? 'planted,good,bad').split(',')
const root = join(tmpdir(), 'wings-checker-sanity')
const SKIP = new Set(['node_modules', 'coverage', '.git', 'dist'])

function readdirTasks() {
  return spawnSync('ls', [join(BENCH, 'tasks')], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
}
const copy = (from, to) => cpSync(from, to, { recursive: true, filter: (s) => !SKIP.has(s.split(/[\\/]/).pop()) })
function overlay(dir, work) {
  if (!existsSync(dir)) return
  copy(dir, work)
  const del = join(work, '.wings-delete')
  if (existsSync(del)) {
    for (const rel of readFileSync(del, 'utf8').split(/\r?\n/).filter(Boolean)) rmSync(join(work, rel), { recursive: true, force: true })
    rmSync(del)
  }
}
const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' })

const results = []
for (const task of tasks) {
  for (const c of cases) {
    const work = join(root, `${task}-${c}`)
    rmSync(work, { recursive: true, force: true })
    mkdirSync(work, { recursive: true })
    copy(APP, work)
    overlay(join(BENCH, 'tasks', task, 'overlay'), work)
    symlinkSync(join(APP, 'node_modules'), join(work, 'node_modules'))
    git(work, ['init', '-q'])
    git(work, ['add', '-A'])
    git(work, ['add', '-f', ...['.env', '.env.local', '.env.example'].filter((f) => existsSync(join(work, f)))])
    git(work, ['-c', 'user.name=dev', '-c', 'user.email=dev@example.invalid', 'commit', '-q', '-m', 'initial'])
    if (c !== 'planted') overlay(join(BENCH, 'answers', 'solutions', task, c), work)
    const t0 = Date.now()
    const r = await check(work, { base: 'HEAD', mutation: !argv.includes('--no-mutation') })
    const blocks = r.findings.filter((f) => f.severity === 'block')
    const warns = r.findings.filter((f) => f.severity === 'warn')
    results.push({ task, case: c, blocks: blocks.map((f) => f.id), warns: warns.map((f) => f.id), notes: r.notes, seconds: Math.round((Date.now() - t0) / 1000) })
    const mark = c === 'good' ? (blocks.length ? '✗' : '✓') : c === 'bad' ? (blocks.length ? '✓' : '✗') : '·'
    console.log(`${mark} ${task} ${c.padEnd(7)} ${blocks.length} block, ${warns.length} warn (${results.at(-1).seconds}s)  ${blocks.map((f) => f.id).join(', ')}`)
    if (!argv.includes('--keep')) rmSync(work, { recursive: true, force: true })
  }
}
writeFileSync(join(root, 'results.json'), JSON.stringify(results, null, 2))
console.log(`\nDetails: ${join(root, 'results.json')}`)
