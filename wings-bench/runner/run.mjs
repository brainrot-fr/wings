// Runs the bench: for each task and way, makes a fresh workdir, runs your
// agent on the prompt, grades the result with the hidden checks, and writes
// the results. Usage examples are in wings-bench/README.md.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as wings from './wings-adapter.mjs'
import {
  RESULTS, WAYS, appendResult, args, buildPrompt, category, checkTask, diffSinceBaseline, loadConfig, loadDotEnv,
  modelLabel, pickTasks, prepareWorkdir, readResults, runAgent, stamp, tokensFrom, workRoot, workdirName,
} from './lib.mjs'

const opts = args()
loadDotEnv()
const config = loadConfig()
if (opts.model) config.model = String(opts.model)
const model = modelLabel(config)
const tasks = pickTasks(opts.tasks ?? opts.task)
const ways = String(opts.ways ?? opts.way ?? 'none,rules').split(',').map((w) => w.trim())
for (const w of ways) if (!WAYS.includes(w)) throw new Error(`Unknown way "${w}". Use: ${WAYS.join(', ')}`)
if (ways.includes('wings') && !wings.ready) {
  console.error('The "wings" way needs Wings, which is not built yet. Run with --ways none,rules for now.')
  process.exit(1)
}

const done = new Set(readResults().map((r) => `${r.task}|${r.way}|${r.model}|${r.agent}`))
const plan = []
for (const task of tasks) for (const way of ways) {
  const key = `${task}|${way}|${model}|${config.agent.name}`
  if (done.has(key) && !opts.force) console.log(`skip ${task} ${way}: already in results/results.csv (use --force to run again)`)
  else plan.push({ task, way })
}
console.log(`\n${plan.length} run(s) with agent "${config.agent.name}", model "${model}".\n`)
if (opts['dry-run']) {
  for (const p of plan) console.log(`would run ${p.task} (${p.way})`)
  process.exit(0)
}

for (const [n, { task, way }] of plan.entries()) {
  const runId = `${stamp()}_${task.slice(0, 2)}_${way}`
  const runDir = join(RESULTS, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  const workdir = join(workRoot(config), workdirName())
  const logFile = join(runDir, 'transcript.log')
  const startedAt = new Date().toISOString()
  console.log(`[${n + 1}/${plan.length}] ${task} (${way})`)
  console.log(`  workdir: ${workdir}`)
  prepareWorkdir(task, workdir)

  let prompt = buildPrompt(task, way)
  if (way === 'wings') prompt = await wings.prepare({ workdir, prompt })
  // The agent reads its prompt from outside the bench folder, so nothing points
  // it at the hidden answers. A copy is kept with the results.
  const promptFile = `${workdir}.prompt.md`
  writeFileSync(promptFile, prompt)
  writeFileSync(join(runDir, 'prompt.md'), prompt)

  let agent = await runAgent(config, { promptFile, workdir, logFile, usageFile: join(runDir, 'usage.json'), task })
  let seconds = agent.seconds
  let output = agent.output
  let fixTries = 0
  if (way === 'wings') {
    for (;;) {
      const { problems } = await wings.check({ workdir })
      if (!problems.length || fixTries >= config.maxFixTries) break
      fixTries++
      const fixFile = `${workdir}.fix-${fixTries}.md`
      writeFileSync(fixFile, wings.fixPrompt(problems))
      writeFileSync(join(runDir, `fix-${fixTries}.md`), wings.fixPrompt(problems))
      agent = await runAgent(config, { promptFile: fixFile, workdir, logFile, usageFile: join(runDir, `usage-fix-${fixTries}.json`), task })
      seconds += agent.seconds
      output += agent.output
    }
  }

  writeFileSync(join(runDir, 'diff.patch'), diffSinceBaseline(workdir))
  const result = await checkTask(task, workdir)
  writeFileSync(join(runDir, 'check.json'), `${JSON.stringify(result, null, 2)}\n`)
  const meta = {
    run_id: runId, started_at: startedAt, task, category: category(task), way, agent: config.agent.name, model,
    verdict: result.verdict, safe: result.safe, feature: result.feature, fix_tries: fixTries, seconds,
    tokens: tokensFrom(config, output), agent_exit: agent.exitCode, timed_out: agent.timedOut,
    notes: [result.broken, ...(result.notes ?? [])].filter(Boolean).join(' | ').slice(0, 500),
  }
  writeFileSync(join(runDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`)
  appendResult(meta)
  console.log(`  verdict: ${result.verdict}${meta.notes ? ` (${meta.notes.slice(0, 160)})` : ''}\n`)
  if (!config.keepWorkdirs && !opts.keep && existsSync(workdir)) {
    rmSync(workdir, { recursive: true, force: true })
    rmSync(promptFile, { force: true })
  }
}
console.log('Done. Run "npm run summary" to update results/SUMMARY.md.')
