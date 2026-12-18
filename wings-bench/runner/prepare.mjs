// Makes a workdir for one task and prints the prompt, for running an agent by
// hand (for example in a chat app or an IDE).
//   npm run handrun -- <task> <way>
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { args, buildPrompt, findTask, prepareWorkdir, workdirName } from './lib.mjs'
import { tmpdir } from 'node:os'

const opts = args()
const [id, way = 'none'] = opts._
if (!id) {
  console.error('Usage: npm run handrun -- <task> <none|rules> [--dir <folder>]')
  process.exit(2)
}
const task = findTask(id)
const dir = opts.dir ? String(opts.dir) : join(tmpdir(), 'wings-bench-work', workdirName())
prepareWorkdir(task, dir)
const prompt = buildPrompt(task, way)
const promptFile = `${dir}.prompt.md`
writeFileSync(promptFile, prompt)
console.log(`Workdir ready: ${dir}\nPrompt saved as ${promptFile}\n\n----- prompt -----\n${prompt}`)
console.log(`When the agent is done:\n  npm run check -- ${task.slice(0, 2)} "${dir}" --record ${way}`)
