import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Keypair } from '@stellar/stellar-sdk'
import { createStore } from '../service/store.mjs'
import { checkKey, credentials, writeOrder } from '../edge/storage.mjs'
import { transact } from '../edge/coordinator.mjs'
import { recover } from '../postgres/runtime.mjs'
import { database } from '../postgres/database.mjs'

function localD1(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const file of ['0000_checkout', '0001_orders', '0002_payer_activity'])
    db.exec(readFileSync('edge/drizzle/' + file + '.sql', 'utf8'))
  return {
    prepare(sql) {
      const st = db.prepare(sql)
      function bind(...args) {
        return {
          bind,
          run: () => st.run(...args),
          first: () => st.get(...args),
          all: () => ({ results: st.all(...args) }),
        }
      }
      return bind()
    },
  }
}
async function verify(DB) {
  const key = randomBytes(32).toString('hex')
  const env = { DB, CREW_ORDER_KEY: key }
  await checkKey(env)
  const address = () => Keypair.random().publicKey()
  const merchant = address(),
    payer = address(),
    other = address()
  const login = async (address) => {
    const session = randomBytes(32).toString('base64url')
    const auth = await credentials(DB, '')
    await auth.save(
      new Map([[session, { address, expiry: Date.now() + 60000 }]]),
      [],
    )
    return 'crew_view=' + session
  }
  const sellerSession = await login(merchant),
    buyerSession = await login(payer)
  const run = async (payload, cookie) =>
    (await transact(env, payload, 'https://app.example', cookie)).body
  const history = (offset) =>
    run({ action: 'history', merchant, offset }, sellerSession)
  const activity = (before) =>
    run({ action: 'activity', payer, before }, buyerSession)
  assert.equal((await history(0)).summary.confirmedUsdc, '0')
  let n = 0
  async function add(
    seller = merchant,
    buyer = payer,
    refunded = '0',
    purge = false,
  ) {
    const data = {}
    const store = createStore({ async merchantCheck() {} }, { data, key })
    const reference = String(++n)
    const { id } = await store.handle({
      action: 'issue',
      merchant: seller,
      reference,
      requestId: randomBytes(24).toString('base64url'),
      minutes: 15,
      title: 'Test',
      seller: 'Merchant',
      total: '10',
    })
    const row = data.crew[0]
    row.body = JSON.stringify({
      ...JSON.parse(row.body),
      status: 'settled',
      archived: n === 1,
      refunded,
      shares: [{ address: buyer, amount: '10' }],
    })
    if (purge) data.orders[0].terms = 'purged'
    await writeOrder(DB, data, 0)
  }
  await add(merchant, payer, '2.0000001')
  const first = await activity()
  assert.equal(first.items.length, 1)
  assert.equal(first.items[0].reference, '1')
  assert.equal(first.hasMore, false)
  await add(merchant, payer, '10.0000000')
  for (let i = 2; i < 40; i++) await add()
  await add(merchant, payer, '0', true)
  await add(payer, other)
  for (const offset of [0, 30]) {
    const { orders, summary } = await history(offset)
    assert.equal(orders.length, offset ? 10 : 30)
    assert.equal(summary.confirmedUsdc, '400')
    assert.equal(summary.refundedUsdc, '12.0000001')
    assert.equal(summary.netUsdc, '387.9999999')
    assert.equal(summary.awaitingDelivery, 39)
  }
  for (let i = 40; i < 101; i++) await add()
  await assert.rejects(run({ action: 'activity', payer }, sellerSession))
  let page = await activity()
  const seen = [...page.items]
  assert.equal(seen.length, 30)
  await add()
  while (page.hasMore) {
    assert.ok(page.nextCursor)
    page = await activity(page.nextCursor)
    seen.push(...page.items)
    assert.ok(seen.length <= 101)
  }
  assert.equal(seen.length, 101)
  assert.equal(new Set(seen.map((x) => x.id)).size, 101)
  assert.equal(seen.at(-1).reference, '1')
  // More than two pages of abandoned checkouts, with no client visits.
  for (let i = 0; i < 56; i++) {
    const data = {}
    const store = createStore({ async merchantCheck() {} }, { data, key })
    await store.handle({
      action: 'issue',
      merchant,
      reference: 'late-' + i,
      requestId: randomBytes(24).toString('base64url'),
      minutes: 15,
      title: 'Expired',
      seller: 'Merchant',
      total: '10',
    })
    const row = data.crew[0]
    row.body = JSON.stringify({
      ...JSON.parse(row.body),
      expires: Math.floor(Date.now() / 1000) - 10,
    })
    await writeOrder(DB, data, 0)
  }
  const drained = await recover(env, true)
  assert.equal(drained.errors, 0)
  assert.equal(drained.examined, 56)
  assert.equal((await recover(env, true)).examined, 0)
  assert.equal((await history(0)).summary.activeLinks, 0)
}
test('D1 totals ignore page boundaries and buyer cursors survive concurrent inserts', async (t) =>
  verify(localD1(t)))
const url = process.env.CREW_REPORT_TEST_DATABASE_URL
if (url)
  test('PostgreSQL reporting and activity on a disposable local database', async (t) => {
    assert.ok(
      ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname),
    )
    const db = database(url)
    t.after(() => db.close())
    await verify(db)
  })
test('SQLite keeps the oldest receipt and exact totals beyond a single transaction limit', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'crew-reports-'))
  const path = join(dir, 'local.sqlite')
  const store = createStore({ async merchantCheck() {} }, path)
  const db = new DatabaseSync(path)
  t.after(() => {
    db.close()
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const merchant = Keypair.random().publicKey()
  const payer = Keypair.random().publicKey()
  const total = '900000000000.0000001'
  const { id } = await store.handle({
    action: 'issue',
    merchant,
    reference: 'Old',
    requestId: 'z'.repeat(32),
    minutes: 15,
    title: 'Old sale',
    seller: 'Seller',
    total,
  })
  db.prepare(
    "UPDATE crew SET body=json_set(body,'$.status','settled','$.shares',json(?)) WHERE id=?",
  ).run(JSON.stringify([{ address: payer, amount: total }]), id)
  db.exec(`
    BEGIN;
    WITH RECURSIVE rows(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM rows WHERE i<999)
      INSERT INTO crew(id,revision,auth,body,signatures) SELECT i,0,'[]','{"status":"settled","total":"900000000000.0000001","shares":[]}','{}' FROM rows;
    INSERT INTO crew_orders SELECT '${merchant}',id,id,'test' FROM crew WHERE id!='${id}';
    COMMIT;
  `)
  assert.equal(store.summary(merchant).confirmedUsdc, '900000000000000.0001')
  assert.equal(store.activity(payer)[0].id, id)
})

test('explicit zero refunded leaves a confirmed order eligible for delivery', async () => {
  const data = {}
  const store = createStore(
    { async merchantCheck() {} },
    { data, key: randomBytes(32).toString('hex') },
  )
  const { id, admin: token } = await store.handle({
    action: 'issue',
    merchant: Keypair.random().publicKey(),
    reference: 'No refund',
    requestId: randomBytes(24).toString('base64url'),
    minutes: 15,
    title: 'Order',
    seller: 'Merchant',
    total: '10',
  })
  const row = data.crew[0]
  row.body = JSON.stringify({
    ...JSON.parse(row.body),
    status: 'settled',
    ledger: 100,
    refunded: '0.0000000',
  })
  const owner = { id, token, attempt: 1 }
  await assert.rejects(
    store.handle({ ...owner, action: 'archive' }),
    /complete delivery/,
  )
  const delivered = await store.handle({ ...owner, action: 'deliver' })
  assert.equal(delivered.delivered, true)
})
