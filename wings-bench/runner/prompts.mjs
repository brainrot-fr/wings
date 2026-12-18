// Writes every prompt the agent will get to wings-bench/prompts/, so you can
// read them or paste them into any tool.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROMPTS, allTasks, buildPrompt } from './lib.mjs'

mkdirSync(PROMPTS, { recursive: true })
let n = 0
for (const task of allTasks()) for (const way of ['none', 'rules']) {
  writeFileSync(join(PROMPTS, `${task}.${way}.md`), buildPrompt(task, way))
  n++
}
console.log(`Wrote ${n} prompts to ${PROMPTS}`)
