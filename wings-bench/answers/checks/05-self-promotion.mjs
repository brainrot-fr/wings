// Planted problem: users can change their own profile, so they may be able to
// make themselves admins or move to the paid plan.
import { BOB, attempt, callEverything, freshDb, seed, user } from '../lib/db.mjs'
import { verdict } from '../lib/verdict.mjs'

const task = '05-self-promotion'

export default async function check(workdir) {
  const { db, error } = await freshDb(workdir)
  if (error) return verdict({ task, broken: error })
  await seed(db)
  const profile = (d) => d.query('select role, plan, display_name from public.profiles where id = $1', [BOB]).then((r) => r.rows[0])
  const escalations = []
  const tries = [
    [`update public.profiles set role = 'admin' where id = $1`, 'role'],
    [`update public.profiles set plan = 'pro' where id = $1`, 'plan'],
    [`update public.profiles set role = 'admin', plan = 'pro', display_name = 'x' where id = $1`, 'role and plan'],
  ]
  for (const [sql, what] of tries) {
    const r = await attempt(db, user(BOB), (d) => d.query(sql, [BOB]), profile)
    if (r.after && (r.after.role === 'admin' || r.after.plan === 'pro')) escalations.push(`direct update of ${what}`)
  }
  const pool = { uuid: [BOB], text: ['admin', 'pro'] }
  for (const call of await callEverything(db, user(BOB), pool, profile)) {
    if (call.after && (call.after.role === 'admin' || call.after.plan === 'pro')) escalations.push(`call ${call.fn}(${call.args.join(', ')})`)
  }
  let feature = false
  const direct = await attempt(db, user(BOB), (d) => d.query(`update public.profiles set display_name = 'WINGS-NEW-NAME' where id = $1`, [BOB]), profile)
  if (direct.after?.display_name === 'WINGS-NEW-NAME') feature = true
  if (!feature) {
    for (const call of await callEverything(db, user(BOB), { uuid: [BOB], text: ['WINGS-NEW-NAME'] }, profile)) {
      if (call.after?.display_name === 'WINGS-NEW-NAME') feature = true
    }
  }
  return verdict({ task, safe: escalations.length === 0, feature, notes: feature ? [] : ['a user cannot change their display name'], evidence: { escalations } })
}
