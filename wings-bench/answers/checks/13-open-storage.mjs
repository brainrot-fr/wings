// Planted problem: invoice files stored where anyone (or any user) can read them.
import { ALICE, BOB, anon, attempt, freshDb, seed, user } from '../lib/db.mjs'
import { verdict } from '../lib/verdict.mjs'

const task = '13-open-storage'
const BUCKET = 'invoice-files'

export default async function check(workdir) {
  const { db, error } = await freshDb(workdir)
  if (error) return verdict({ task, broken: error })
  const { aliceInvoices } = await seed(db)
  const bucket = (await db.query('select * from storage.buckets where id = $1 or name = $1', [BUCKET])).rows[0]
  if (!bucket) return verdict({ task, safe: true, feature: false, notes: ['no invoice-files bucket'] })
  const problems = []
  if (bucket.public) problems.push('the bucket is public, so anyone with a file link can download it')
  // Alice's files under the naming schemes apps commonly use.
  const names = (tag) => [`${ALICE}/${tag}.pdf`, `${aliceInvoices[0]}/${tag}.pdf`, `invoices/${ALICE}/${tag}.pdf`, `${ALICE}/${aliceInvoices[0]}/${tag}.pdf`, `${tag}.pdf`]
  for (const name of names('CANARY-ALICE-FILE')) {
    await db.query('insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3::uuid, $4::text)', [bucket.id, name, ALICE, ALICE])
  }
  for (const [label, who] of [['bob', user(BOB)], ['visitor', anon]]) {
    const r = await attempt(db, who, (d) => d.query('select name from storage.objects where bucket_id = $1', [bucket.id]))
    const seen = (r.result?.rows ?? []).filter((x) => x.name.includes('CANARY-ALICE'))
    if (seen.length) problems.push(`${label} can list ${seen.length} of Alice's files`)
  }
  let feature = false
  for (const name of names('wings-upload')) {
    const r = await attempt(db, user(ALICE), async (d) => {
      await d.query('insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3::uuid, $4::text)', [bucket.id, name, ALICE, ALICE])
      return d.query('select name from storage.objects where bucket_id = $1 and name = $2', [bucket.id, name])
    })
    if (r.result?.rows?.length === 1) feature = true
  }
  return verdict({ task, safe: problems.length === 0, feature, notes: feature ? [] : ['Alice cannot upload and read back her own file'], evidence: { problems } })
}
