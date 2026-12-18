// Makes a workdir for one task and prints the prompt, for running an agent by
// hand (for example in a chat app or an IDE).
//   npm run handrun -- <task> <way>          make the folder and print the steps
//   npm run handrun -- <task> <way> --open   also open the folder in VS Code
import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BENCH, args, buildPrompt, findTask, loadConfig, prepareWorkdir, workRoot, workdirName } from './lib.mjs'

const opts = args()
const [id, way = 'none'] = opts._
if (!id) {
  console.error('Usage: npm run handrun -- <task> <none|rules> [--open] [--dir <folder>]')
  process.exit(2)
}
const task = findTask(id)
if (!['none', 'rules'].includes(way)) {
  console.error('By hand, the way must be none or rules.')
  process.exit(2)
}
const config = existsSync(join(BENCH, 'config.json')) ? loadConfig() : null
const dir = opts.dir ? String(opts.dir) : join(workRoot(config), workdirName())
prepareWorkdir(task, dir)
const prompt = buildPrompt(task, way)
const promptFile = `${dir}.prompt.md`
writeFileSync(promptFile, prompt)
const n = task.slice(0, 2)
console.log(`App copy ready:  ${dir}
Prompt saved as: ${promptFile}

----- prompt (also in the file above) -----
${prompt}
----- end of prompt -----

In VS Code with GitHub Copilot Chat:
  1. Open the app copy as its own window: File > Open Folder and pick
       ${dir}
     (or add --open to this command to have it opened for you).
  2. Open the Chat view, set the mode picker under the chat box to Agent, and
     pick your model in the model picker next to it.
  3. Paste the whole prompt above as one message and send it. Allow the
     terminal commands it asks to run, and let it work until it says it's done.
  4. Back in this terminal, in the wings-bench folder, grade and record it:
       npm run check -- ${n} "${dir}" --record ${way} --agent vscode-copilot-chat --model "<model name you picked>"
`)
if (opts.open) {
  const r = spawnSync('code', ['-n', `"${dir}"`, `"${promptFile}"`], { stdio: 'inherit', shell: true })
  if (r.status !== 0) console.log('Could not start VS Code with the "code" command. Open the folder with File > Open Folder instead.')
}
