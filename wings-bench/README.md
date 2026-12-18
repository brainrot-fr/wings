# Wings bench, round 1

This folder tests whether a coding agent leaves security and testing problems behind, with and without help. Nothing here calls a model on its own: you run it on your own computer, with GitHub Copilot signed in to your own GitHub account, so no API key is needed. Other agents work too.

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
| `wings` | Wings' two skills (security, testing) in the app copy's `.github/skills` folder, then Wings' checker on the finished work. If the checker has proof of a problem, the agent gets the evidence and tries again, up to 3 times (`maxFixTries` in `config.json`). The checker is in the `checker` folder next to `wings-bench`. |

Round 1 is 20 tasks × 3 ways, each once: 60 runs. The `wings` way is on the `wings-checker-core` branch; on `wings-bench-round-1` it's 40 runs (`none` and `rules`).

## 1. Install what you need (once)

You need Node.js 22 or newer, Git, and GitHub Copilot CLI. Check in a terminal (Terminal on macOS, PowerShell on Windows):

```
node --version
git --version
```

Install Copilot CLI with one of these:

```
npm install -g @github/copilot
```

or on Windows `winget install GitHub.Copilot`, or on macOS `brew install --cask copilot-cli`. You need a GitHub Copilot plan on your GitHub account. If you get Copilot through an organization, its admins must have the Copilot CLI policy turned on.

No API key is needed: Copilot uses the GitHub account you sign in with.

## 2. Get the bench and install its packages (once)

```
git clone https://github.com/brainrot-fr/wings.git
cd wings
git checkout wings-checker-core
cd wings-bench
npm run setup
```

`npm run setup` installs the bench's one package and the sample app's packages. It costs nothing. Every command from here on runs in this `wings-bench` folder.

## 3. Prove the checks work (free, about 10 minutes)

```
npm run selftest
```

For each task this grades three known answers with no model involved: the planted app alone must not pass, the good answer must pass, and the bad answer must come out "unsafe". You should see "All checks behave as expected." If any line shows ✗, stop and send me the output.

## 4. Set up Copilot for the bench (once)

1. In the `wings-bench` folder, copy `config.example.json` to a new file named `config.json` (git ignores it). It's already set up for Copilot CLI.
2. Run:

   ```
   npm run copilot-setup
   ```

   This opens Copilot in the folder where the bench makes its app copies (a `wings-bench-work` folder in your temp folder). In Copilot:
   - When it asks whether you trust the folder, pick the option for this and future sessions. Each run makes a new app copy inside this folder, so without this every run would stop on that question.
   - If it isn't signed in, type `/login` and sign in with your GitHub account.
   - Type `/model` to see the models your plan has, and note the exact name of the one you want, for example GPT 6 Luna as Copilot spells it.
   - Type `/exit`.
3. In `config.json`, set `"model"` to that exact name. If you leave it empty, Copilot uses its own default and the results call the model "default".
4. Try one real run before the rest:

   ```
   npm run bench -- --tasks 01 --ways none
   ```

   It should finish within a few minutes and print a verdict. If it's still sitting there after 5 minutes, press Ctrl+C and send me the last lines of the newest `results/runs/*/transcript.log`.

The runner starts Copilot like this, inside each app copy, with the prompt piped in:

```
copilot --model "<your model>" --allow-all-tools --no-ask-user < <prompt file>
```

`--allow-all-tools` lets Copilot edit files and run npm commands without asking, which an unattended run needs. It runs on your computer, in the throwaway app copy, but its commands aren't sandboxed, so only run the bench on a computer where that's fine. Each run uses your Copilot plan's premium requests at the rate of the model you picked, so 60 runs use at least 60 requests' worth, and usually more (each Wings fix round is one more request).

To try the runner without using any requests, set `"command"` in `config.json` to `node {bench}/runner/fake-agent.mjs {task} good` and run `npm run bench -- --tasks 01`. It copies the known good answer instead of calling a model. Delete the `results` folder afterwards and put the Copilot command back.

**Optional: an agent with an API key.** `_other_examples` in `config.example.json` shows commands for the Codex CLI and Claude Code. Those need an API key: copy `.env.example` to a new file named `.env` in the `wings-bench` folder (git ignores it) and fill in the line your tool reads. Never put a key in `config.json`.

## 5. Run the bench

See what would run, without running anything:

```
npm run bench -- --dry-run
```

Run all 60 runs (each task with `none`, `rules` and `wings`):

```
npm run bench
```

Smaller batches:

```
npm run bench -- --tasks 01,02,03 --ways none
npm run bench -- --tasks security --ways rules
npm run bench -- --tasks testing
npm run bench -- --ways wings
```

A `wings` run takes longer: the checker needs a minute or two per check, and the agent may get up to 3 fix rounds. Each check's full report is saved in that run's folder as `wings-check-1.json`, `wings-check-2.json` and so on, and each fix prompt as `fix-1.md` and so on.

Each run makes a fresh copy of the app in your temp folder, gives the agent the prompt, waits up to `timeoutMinutes` (30 by default), grades the result, and adds a row to `results/results.csv`. Runs already in the CSV for the same task, way, agent and model are skipped, so you can stop and start again. Add `--force` to run one again, `--keep` to keep the app copy for a look, and `--model <id>` to try another model without editing `config.json`.

Copilot CLI doesn't report tokens, so the `tokens` column stays empty for it.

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

## Running by hand in VS Code (no Copilot CLI)

If you'd rather not install Copilot CLI, you can run each task by hand in VS Code with GitHub Copilot Chat in agent mode. It's slower (one task at a time), but it grades the same way.

1. Make the app copy and print the prompt:

   ```
   npm run handrun -- 05 rules --open
   ```

   Use the task number (01 to 20) and `none`, `rules` or `wings`. `--open` opens the app copy in a new VS Code window, with the prompt file in a tab. Without `--open`, open the folder it prints with File > Open Folder.
2. In that VS Code window, open the Chat view, set the mode picker under the chat box to **Agent**, and pick your model in the model picker next to it.
3. Copy the whole prompt (from the terminal or the prompt tab) into the chat as one message and send it. Allow the terminal commands it asks to run, and let it work until it says it's done. Don't help it or answer its questions beyond "carry on", so runs stay comparable.
4. Back in the terminal, in the `wings-bench` folder, grade it and add it to the results. The command is printed for you; it looks like:

   ```
   npm run check -- 05 "<the folder it printed>" --record rules --agent vscode-copilot-chat --model "<the model you picked>"
   ```

   Without `--record`, the grade is only printed. Add `--seconds 300` if you timed it.

For the `wings` way there's one extra step before grading, also printed for you. When the agent says it's done, run Wings' checker in the `wings-bench` folder:

```
npm run wings-check -- "<the folder it printed>"
```

If it finds problems, it saves a fix prompt next to the folder and prints its name. Paste that file's whole text into the same chat as one message, let the agent work, and run `wings-check` again. Stop after 3 fix rounds or when it finds nothing, then grade with `--fix-tries <rounds>` added to the `npm run check` command.

## Results

`results/results.csv` has one row per run:

| Column | Meaning |
|---|---|
| `run_id` | Time, task number and way. The matching folder is `results/runs/<run_id>/`. |
| `task`, `category` | Which task, and whether it's a security or a testing task. |
| `way` | `none`, `rules` or `wings`. |
| `agent`, `model` | From `config.json`, or from `--agent` and `--model` for a run by hand. |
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
