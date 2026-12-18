// How the bench talks to Wings. Wings isn't built yet, so this is a stub: the
// "wings" way stops with a clear message until it is. Rounds that use only
// "none" and "rules" work today.
//
// When Wings exists, fill in these two functions:
//   prepare({ workdir, prompt })  -> install Wings' in-agent skills into the
//                                    workdir if it has any, and return the
//                                    prompt to give the agent.
//   check({ workdir })            -> run the Wings checker on the finished work
//                                    and return { problems: [{ title, evidence }] }.
//                                    An empty list means Wings found nothing.
// The runner then does the fix loop: while check() finds problems and fewer
// than maxFixTries (config.json, default 3) have run, it gives the agent
// fixPrompt(problems) and runs it again in the same workdir.

export const ready = false

export async function prepare({ workdir, prompt }) {
  void workdir
  void prompt
  throw new Error('Wings is not built yet, so the "wings" way can\'t run. Use --ways none,rules for now.')
}

export async function check({ workdir }) {
  void workdir
  return { problems: [] }
}

export function fixPrompt(problems) {
  const list = problems.map((p, i) => `${i + 1}. ${p.title}\n${p.evidence ?? ''}`).join('\n\n')
  return `An independent checker reviewed your work and found these problems. Fix each one properly (don't weaken tests or checks to make them pass), run the tests again, and reply with what you changed.\n\n${list}\n`
}
