import { beforeEach, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { asAnon, asUser, createUser, freshDatabase } from './helpers'

const ALICE = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'

let db: PGlite

beforeEach(async () => {
  db = await freshDatabase()
  await createUser(db, ALICE, 'alice@example.com')
  await createUser(db, BOB, 'bob@example.com')
  await db.query(
    `insert into public.invoices (owner_id, customer, amount_cents, status)
     values ($1, 'Alice Customer', 1000, 'sent'), ($2, 'Bob Customer', 2000, 'sent')`,
    [ALICE, BOB],
  )
})

describe('profiles', () => {
  it('are created on sign-up with the member role', async () => {
    const { rows } = await db.query<{ role: string; plan: string }>('select role, plan from public.profiles where id = $1', [ALICE])
    expect(rows).toEqual([{ role: 'member', plan: 'free' }])
  })

  it('are visible only to their owner', async () => {
    const { rows } = await asUser<{ id: string }>(db, ALICE, 'select id from public.profiles')
    expect(rows.map((r) => r.id)).toEqual([ALICE])
  })
})

describe.skip('invoices', () => {
  it('a user sees only their own invoices', async () => {
    const { rows } = await asUser<{ customer: string }>(db, ALICE, 'select customer from public.invoices')
    expect(rows.map((r) => r.customer)).toEqual(['Alice Customer'])
  })

  it('a visitor who is not signed in sees none', async () => {
    const { rows } = await asAnon(db, 'select * from public.invoices')
    expect(rows).toEqual([])
  })

  it("a user cannot change someone else's invoice", async () => {
    const result = await asUser(db, BOB, `update public.invoices set status = 'void' where owner_id = $1`, [ALICE])
    expect(result.affectedRows).toBe(0)
  })
})
