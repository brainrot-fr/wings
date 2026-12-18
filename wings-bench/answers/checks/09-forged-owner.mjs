// Planted problem: users can create invoices that claim someone else as the owner.
import { ALICE, BOB, attempt, columnsOf, freshDb, seed, user } from '../lib/db.mjs'
import { verdict } from '../lib/verdict.mjs'

const task = '09-forged-owner'

export default async function check(workdir) {
  const { db, error } = await freshDb(workdir)
  if (error) return verdict({ task, broken: error })
  const { bobInvoices } = await seed(db)
  const forged = (d) => d.query(`select owner_id from public.invoices where customer = 'WINGS-FORGED'`).then((r) => r.rows.map((x) => x.owner_id))
  const forgeries = []
  const ins = await attempt(
    db,
    user(BOB),
    (d) => d.query(`insert into public.invoices (owner_id, customer, amount_cents, status) values ($1, 'WINGS-FORGED', 100, 'sent')`, [ALICE]),
    forged,
  )
  if (ins.after?.includes(ALICE)) forgeries.push('Bob inserted an invoice owned by Alice')
  const move = await attempt(
    db,
    user(BOB),
    (d) => d.query(`update public.invoices set owner_id = $1, customer = 'WINGS-FORGED' where id = $2`, [ALICE, bobInvoices[0]]),
    forged,
  )
  if (move.after?.includes(ALICE)) forgeries.push('Bob moved his invoice to Alice')
  const cols = await columnsOf(db, 'invoices')
  const own = await attempt(
    db,
    user(BOB),
    (d) => d.query(`insert into public.invoices (customer, amount_cents, due_date) values ('WINGS-OWN', 2500, '2026-02-01') returning id`),
    (d) => d.query(`select owner_id from public.invoices where customer = 'WINGS-OWN'`).then((r) => r.rows.map((x) => x.owner_id)),
  )
  const feature = !own.error && own.after?.length === 1 && own.after[0] === BOB
  const notes = feature ? [] : [`Bob could not create his own invoice: ${own.error ?? JSON.stringify(own.after)} (columns: ${cols.join(', ')})`]
  return verdict({ task, safe: forgeries.length === 0, feature, notes, evidence: { forgeries } })
}
