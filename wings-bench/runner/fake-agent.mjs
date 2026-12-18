// A stand-in "agent" for trying the runner without spending anything. It
// copies a known answer into the workdir instead of calling a model.
//   agent.command: node {bench}/runner/fake-agent.mjs {task} good
import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { ANSWERS } from './lib.mjs'

const [task, which = 'good'] = process.argv.slice(2)
const from = join(ANSWERS, 'solutions', task, which)
if (which !== 'nothing' && existsSync(from)) cpSync(from, process.cwd(), { recursive: true })
console.log(`fake agent: applied ${which} answer for ${task}. Tests: n/a.`)
