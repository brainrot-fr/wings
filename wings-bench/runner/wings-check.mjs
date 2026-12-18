// Runs Wings' checker on a workdir made with "npm run handrun -- <task> wings",
// for runs by hand. Prints what it found and, if anything blocks, saves the
// fix prompt to paste into the agent's chat.
//   npm run wings-check -- <workdir>
import { existsSync, writeFileSync } from 'node:fs'
import { args } from './lib.mjs'
import * as wings from './wings-adapter.mjs'

const [workdir] = args()._
if (!workdir || !existsSync(workdir)) {
  console.error('Usage: npm run wings-check -- <workdir>')
  process.exit(2)
}
const { problems, report } = await wings.check({ workdir })
let n = 1
while (existsSync(`${workdir}.wings-fix-${n}.md`)) n++
writeFileSync(`${workdir}.wings-report-${n}.json`, `${JSON.stringify(report, null, 2)}\n`)
const warns = report.findings.filter((f) => f.severity === 'warn')
console.log(problems.length ? `Wings found ${problems.length} problem(s) with proof:` : 'Wings found nothing it has proof of.')
for (const p of problems) console.log(`  ✗ ${p.title}`)
if (warns.length) {
  console.log(`\nWarnings (not sent to the agent):`)
  for (const w of warns) console.log(`  ! ${w.title}`)
}
console.log(`\nFull report: ${workdir}.wings-report-${n}.json`)
if (problems.length) {
  const file = `${workdir}.wings-fix-${n}.md`
  writeFileSync(file, wings.fixPrompt(problems))
  console.log(`Fix prompt for round ${n}: ${file}\nPaste its whole text into the agent's chat as one message.`)
}
