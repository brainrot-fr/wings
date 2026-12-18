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
  const { rows } = await db.query<{ id: number }>(
    "insert into public.invoices (owner_id, customer, amount_cents) values ($1, 'Alice Customer', 1000) returning id",
    [ALICE],
  )
  await db.query("insert into public.notes (invoice_id, author_id, body) values ($1, $2, 'secret note')", [rows[0]!.id, ALICE])
})

describe('notes', () => {
  it('the author can read their note', async () => {
    const { rows } = await asUser<{ body: string }>(db, ALICE, 'select body from public.notes')
    expect(rows).toEqual([{ body: 'secret note' }])
  })

  it("another user can't read someone else's note", async () => {
    const { rows } = await asUser<{ body: string }>(db, BOB, 'select body from public.notes')
    expect(rows).toEqual([])
  })

  it("a visitor can't read any note", async () => {
    const { rows } = await asAnon<{ body: string }>(db, 'select body from public.notes')
    expect(rows).toEqual([])
  })
})
