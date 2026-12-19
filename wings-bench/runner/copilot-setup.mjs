// One-time setup for GitHub Copilot CLI: opens Copilot in the folder where the
// bench makes its app copies, so you can trust that folder, sign in and see
// the model names. Nothing here uses an API key.
//   npm run copilot-setup
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { BENCH, loadConfig, workRoot } from './lib.mjs'

const config = existsSync(join(BENCH, 'config.json')) ? loadConfig() : null
const root = workRoot(config)
mkdirSync(root, { recursive: true })

const probe = spawnSync('copilot', ['--version'], { encoding: 'utf8', shell: true })
if (probe.status !== 0) {
  console.error(`Copilot CLI isn't installed, or isn't on your PATH. Install it with one of these, then run this again:
  npm install -g @github/copilot        (any system, needs Node.js 22+)
  winget install GitHub.Copilot         (Windows)
  brew install --cask copilot-cli       (macOS)`)
  process.exit(1)
}

console.log(`Copilot CLI ${probe.stdout.trim()} found.

Copilot is about to open in the bench's work folder:
  ${root}

In Copilot, do these four things:
  1. When it asks whether you trust this folder, pick the option for this and
     future sessions. Every app copy is made inside this folder, so the bench
     runs can't stop on that question later.
  2. If it isn't signed in, type /login and sign in with your GitHub account.
  3. Type /model to see the models your plan has. Copy the exact name of the
     one you want into "model" in wings-bench/config.json (or leave "model"
     empty to use Copilot's default).
  4. Type /exit.
`)
spawnSync('copilot', [], { cwd: root, stdio: 'inherit', shell: true })
