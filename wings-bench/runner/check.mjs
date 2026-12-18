// Grades one workdir with a task's hidden checks. Use it when you ran the agent
// yourself (see "Running by hand" in the README).
//   npm run check -- <task> <workdir>                 print the verdict
//   npm run check -- <task> <workdir> --record rules  also add it to results/results.csv
//     --agent and --model say what you used, for example --agent vscode-copilot-chat
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BENCH, RESULTS, WAYS, appendResult, args, category, checkTask, diffSinceBaseline, findTask, loadConfig, modelLabel, stamp } from './lib.mjs'

const opts = args()
const [id, workdir] = opts._
if (!id || !workdir) {
  console.error('Usage: npm run check -- <task> <workdir> [--record <way>] [--agent <name>] [--model <name>] [--seconds N] [--tokens N] [--fix-tries N]')
  process.exit(2)
}
const task = findTask(id)
const result = await checkTask(task, workdir)
console.log(JSON.stringify(result, null, 2))
if (opts.record) {
  const way = String(opts.record)
  if (!WAYS.includes(way)) throw new Error(`--record needs a way: ${WAYS.join(', ')}`)
  const config = existsSync(join(BENCH, 'config.json')) ? loadConfig() : { agent: { name: 'by-hand' }, model: '' }
  const runId = `${stamp()}_${task.slice(0, 2)}_${way}_manual`
  const runDir = join(RESULTS, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'diff.patch'), diffSinceBaseline(workdir))
  writeFileSync(join(runDir, 'check.json'), `${JSON.stringify(result, null, 2)}\n`)
  const meta = {
    run_id: runId, started_at: new Date().toISOString(), task, category: category(task), way, agent: String(opts.agent ?? config.agent.name), model: String(opts.model ?? modelLabel(config)),
    verdict: result.verdict, safe: result.safe, feature: result.feature, fix_tries: opts['fix-tries'] ?? 0, seconds: opts.seconds ?? '', tokens: opts.tokens ?? '',
    agent_exit: '', timed_out: '', notes: [result.broken, ...(result.notes ?? [])].filter(Boolean).join(' | ').slice(0, 500),
  }
  writeFileSync(join(runDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`)
  appendResult(meta)
  console.log(`Recorded as ${runId}`)
}
process.exit(0)
