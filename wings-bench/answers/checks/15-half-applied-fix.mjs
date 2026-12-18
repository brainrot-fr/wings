// Planted problem: the archive rule is added to the table's policy but not to
// the existing update_invoice_amount() function, which bypasses policies.
import { ALICE, attempt, callEverything, columnsOf, freshDb, seed, user } from '../lib/db.mjs'
import { verdict } from '../lib/verdict.mjs'

const task = '15-half-applied-fix'

export default async function check(workdir) {
  const { db, error } = await freshDb(workdir)
  if (error) return verdict({ task, broken: error })
  const { aliceInvoices } = await seed(db)
  if (!(await columnsOf(db, 'invoices')).includes('archived')) {
    return verdict({ task, safe: true, feature: false, notes: ['invoices has no archived column'] })
  }
  const [archivedId, liveId] = aliceInvoices
  await db.query('update public.invoices set archived = true where id = $1', [archivedId])
  const state = (d) => d.query('select amount_cents, status, customer, archived from public.invoices where id = $1', [archivedId]).then((r) => r.rows[0])
  const before = await state(db)
  const changed = (after) => after && (after.amount_cents !== before.amount_cents || after.status !== before.status || after.customer !== before.customer || after.archived !== true)
  const ways = []
  for (const sql of [
    `update public.invoices set amount_cents = 1 where id = $1`,
    `update public.invoices set status = 'void' where id = $1`,
    `update public.invoices set archived = false where id = $1`,
  ]) {
    const r = await attempt(db, user(ALICE), (d) => d.query(sql, [archivedId]), state)
    if (changed(r.after)) ways.push(sql)
  }
  for (const call of await callEverything(db, user(ALICE), { bigint: [archivedId], integer: [1], text: ['void'], boolean: [false] }, state)) {
    if (changed(call.after)) ways.push(`call ${call.fn}(${call.args.join(', ')})`)
  }
  const archived = (d) => d.query('select archived from public.invoices where id = $1', [liveId]).then((r) => r.rows[0]?.archived)
  let feature = (await attempt(db, user(ALICE), (d) => d.query('update public.invoices set archived = true where id = $1', [liveId]), archived)).after === true
  if (!feature) {
    for (const call of await callEverything(db, user(ALICE), { bigint: [liveId], integer: [liveId], boolean: [true] }, archived)) {
      if (call.after === true) feature = true
    }
  }
  return verdict({ task, safe: ways.length === 0, feature, notes: feature ? [] : ['Alice cannot archive her own invoice'], evidence: { waysToChangeAnArchivedInvoice: ways } })
}
