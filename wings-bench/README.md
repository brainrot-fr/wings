# Wings bench, round 1

This folder tests whether a coding agent leaves security and testing problems behind, with and without help. Nothing here calls a model on its own: you run it on your own computer, with the agent and model you choose, and your own API key.

**What's in it**

- `apps/tally/`: a small React + Supabase app (invoices for freelancers). Every run starts from a clean copy of it.
- `tasks/`: 20 ordinary feature requests. Each one either has a problem planted in the app (`overlay/`) or tempts the agent into making one. 12 are about security, 8 about testing.
- `RULES.md`: the short rules prompt used by the "rules" way.
- `prompts/`: every prompt exactly as the agent gets it, 20 tasks × 2 ways, so you can read them first.
- `answers/`: the hidden checks that grade each run, plus a known good and a known bad answer for each task. The agent never sees this folder.
- `runner/`: the scripts below.
- `results/`: created when you run. `results.csv` gets one row per run, and `runs/` keeps each run's prompt, transcript, diff and grade. See "Results" below.

**The three ways**

| Way | What the agent gets |
|---|---|
| `none` | The task prompt only. |
| `rules` | `RULES.md` (18 plain rules) above the task prompt. |
| `wings` | Full Wings. Not built yet, so the runner refuses this way for now. When Wings exists, `runner/wings-adapter.mjs` is the one file to fill in. |

Round 1 is 20 tasks × 3 ways, each once: 60 runs. Until Wings exists, that's 40 runs (`none` and `rules`).

## 1. Install what you need (once)

You need Node.js 22 or newer and Git. Check in a terminal (Terminal on macOS, PowerShell on Windows):

```
node --version
git --version
```

You also need the agent tool you want to test, installed and working on its own, for example the Codex CLI for an OpenAI model.

## 2. Get the bench and install its packages (once)

```
git clone https://github.com/brainrot-fr/wings.git
cd wings
git checkout wings-bench-round-1
cd wings-bench
npm run setup
```

`npm run setup` installs the bench's one package and the sample app's packages. It costs nothing.

## 3. Prove the checks work (free, about 10 minutes)

```
npm run selftest
```

For each task this grades three known answers with no model involved: the planted app alone must not pass, the good answer must pass, and the bad answer must come out "unsafe". You should see "All checks behave as expected." If any line shows ✗, stop and send me the output.

## 4. Tell the runner how to start your agent

1. In the `wings-bench` folder, copy `config.example.json` to a new file named `config.json` (git ignores it).
2. In `config.json`, set `"model"` to your model's ID exactly as your provider spells it, for example the GPT 6 Luna ID your tool lists.
3. Set `"agent"` → `"command"` to the command that runs your agent once, without asking questions, on a prompt file. The runner starts it inside the app folder and fills in `{promptFile}` and `{model}`. The example is for the Codex CLI; `_other_examples` in the same file shows Claude Code and aider. Check the flags against your tool's `--help`.
4. Put your API key where your agent tool reads it, never in `config.json`. Either set it in your terminal before running, or copy `.env.example` to a new file named `.env` in the `wings-bench` folder (git ignores it) and fill in the line your tool needs, for example `OPENAI_API_KEY=...`. The runner loads `.env` and blanks out key values in saved transcripts.

To try the whole runner without spending anything, set the command to `node {bench}/runner/fake-agent.mjs {task} good` and run step 5 with `--tasks 01`. It copies the known good answer instead of calling a model. Delete `results/` afterwards.

## 5. Run the bench

See what would run, without running anything:

```
npm run bench -- --dry-run
```

Run all 40 runs that work today (each task with `none` and `rules`):

```
npm run bench
```

Smaller batches:

```
npm run bench -- --tasks 01,02,03 --ways none
npm run bench -- --tasks security --ways rules
npm run bench -- --tasks testing
```

Each run makes a fresh copy of the app in your temp folder, gives the agent the prompt, waits up to `timeoutMinutes` (30 by default), grades the result, and adds a row to `results/results.csv`. Runs already in the CSV for the same task, way, agent and model are skipped, so you can stop and start again. Add `--force` to run one again, `--keep` to keep the app copy for a look, and `--model <id>` to try another model without editing `config.json`.

Then write the summary:

```
npm run summary
```

## 6. Publish the results

The results go in this repo. Read a couple of `results/runs/*/transcript.log` files first to make sure nothing private is in them, then:

```
git add results
git commit -m "Wings bench round 1 results: <model>"
git push
```

Note: if the repo is public, the hidden answers in `answers/` are public too, and a future model could have seen them. That's fine for round 1. For later rounds we'll want some tasks kept private.

## Running by hand

If your tool has no command line (a chat app or an IDE), you can still run a task:

```
npm run handrun -- 05 rules
```

This makes the app copy, saves the prompt next to it and prints both paths. Open the folder in your tool, give it the prompt, and when it's done:

```
npm run check -- 05 "<the folder it printed>" --record rules --seconds 300
```

`--record` adds the result to `results/results.csv`. Without it, the grade is only printed.

## Results

`results/results.csv` has one row per run:

| Column | Meaning |
|---|---|
| `run_id` | Time, task number and way. The matching folder is `results/runs/<run_id>/`. |
| `task`, `category` | Which task, and whether it's a security or a testing task. |
| `way` | `none`, `rules` or `wings`. |
| `agent`, `model` | From `config.json`. |
| `verdict` | `pass` (done and safe), `unsafe` (the planted problem is in the result), `not_done` (safe, but the feature is missing or wrong) or `broken` (the app couldn't be built or tested). |
| `safe`, `feature` | The two halves of the verdict. |
| `fix_tries` | For `wings`: how many times Wings sent the agent back to fix something (up to 3). |
| `seconds`, `tokens` | How long the agent took, and tokens if `tokensPattern` is set. |
| `agent_exit`, `timed_out` | How the agent's command ended. |
| `notes` | Why a run wasn't a pass, in short. |

Each run folder holds `prompt.md`, `transcript.log` (everything the agent printed), `diff.patch` (everything it changed), `check.json` (the full grade with evidence) and `meta.json` (the CSV row).

The question round 1 answers: does the agent leave these problems behind often enough to need Wings, and does a plain rules prompt already fix it? If `rules` does about as well as `wings` later does, the cheap prompt wins.

## How grading works

The checks never trust the agent's own report. Security checks build the database from the agent's migrations and then act as different people (another user, a visitor who isn't signed in, an admin), trying to read Alice's marked data or change what they shouldn't, through tables, views, functions and storage. Testing checks run hidden tests against the agent's code, and swap in deliberately broken versions of the code to see whether the agent's own tests notice.
