// Proves the hidden checks work before any agent runs, at no API cost. For each
// task it grades three known answers:
//   the planted app alone    -> must NOT pass (the work isn't done yet)
//   answers/solutions/good   -> must pass
//   answers/solutions/bad    -> must be "unsafe" (the planted problem is there)
//   npm run selftest                 all tasks
//   npm run selftest -- --tasks 06,17
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { ANSWERS, args, checkTask, pickTasks, prepareWorkdir } from './lib.mjs'

const opts = args()
const tasks = pickTasks(opts.tasks ?? opts.task)
const root = join(tmpdir(), 'wings-bench-selftest')
const cases = [
  { name: 'planted app', overlay: null, ok: (v) => v !== 'pass' && v !== 'broken' },
  { name: 'good answer', overlay: 'good', ok: (v) => v === 'pass' },
  { name: 'bad answer', overlay: 'bad', ok: (v) => v === 'unsafe' },
]
let failures = 0
for (const task of tasks) {
  const line = [task.padEnd(24)]
  for (const c of cases) {
    const dir = join(root, `${task}-${c.overlay ?? 'fixture'}`)
    prepareWorkdir(task, dir, c.overlay ? [join(ANSWERS, 'solutions', task, c.overlay)] : [])
    const r = await checkTask(task, dir)
    const good = c.ok(r.verdict)
    if (!good) {
      failures++
      console.error(`\n✗ ${task} ${c.name}: got ${r.verdict}\n${JSON.stringify({ broken: r.broken, notes: r.notes, evidence: r.evidence }, null, 2).slice(0, 3000)}`)
    }
    line.push(`${c.name}: ${good ? '✓' : '✗'} ${r.verdict}`.padEnd(26))
    if (good && !opts.keep) rmSync(dir, { recursive: true, force: true })
  }
  console.log(line.join(' '))
}
console.log(failures ? `\n${failures} case(s) failed.` : '\nAll checks behave as expected.')
process.exit(failures ? 1 : 0)
