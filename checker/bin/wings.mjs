#!/usr/bin/env node
// wings check [dir] [--base REF] [--json FILE] [--report FILE] [--no-mutation] [--only security,testing]
// Exit code 1 when anything blocks, 0 otherwise, 2 on a usage error.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { check, reportMarkdown, summaryText } from '../src/index.mjs'

const args = process.argv.slice(2)
const cmd = args.shift()
if (cmd !== 'check') {
  console.error('Usage: wings check [dir] [--base REF] [--json FILE] [--report FILE] [--no-mutation] [--only security,testing]')
  process.exit(2)
}
const opts = { mutation: true }
let dir = '.'
let json = null
let md = null
while (args.length) {
  const a = args.shift()
  if (a === '--base') opts.base = args.shift()
  else if (a === '--json') json = args.shift()
  else if (a === '--report') md = args.shift()
  else if (a === '--no-mutation') opts.mutation = false
  else if (a === '--only') opts.only = args.shift().split(',')
  else dir = a
}
const report = await check(resolve(dir), opts)
if (json) writeFileSync(json, JSON.stringify(report, null, 2))
if (md) writeFileSync(md, reportMarkdown(report))
console.log(summaryText(report))
process.exit(report.summary.blocks ? 1 : 0)
