import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { Keypair } from '@stellar/stellar-sdk'
import { harness, proofs, key } from './fixtures/gateway.mjs'
import { paymentLedger } from './fixtures/payments.mjs'
import { localD1 } from './fixtures/local-d1.mjs'
import { database } from '../postgres/database.mjs'
import { digest, readOrders, writeOrder } from '../edge/storage.mjs'
import {
  d1Inventory,
  pgInventory,
  sqliteInventory,
  sqliteSlotIndex,
} from '../service/ticket-inventory.mjs'

const url = process.env.CREW_PERSONAL_TEST_DATABASE_URL
const now = () => Math.floor(Date.now() / 1000)

// Force both isolates to observe identical inventory before either commits.
function simultaneous(db) {
  let waiting = 0
  const { promise, resolve } = Promise.withResolvers()
  return {
    ...db,
    prepare(query) {
      const stmt = db.prepare(query)
      if (![pgInventory, d1Inventory].includes(query)) return stmt
      return {
        bind(...args) {
          return {
            async all() {
              const rows = await stmt.bind(...args).all()
              if (++waiting === 2) resolve()
              await promise
              return rows
            },
          }
        },
      }
    },
  }
}

for (const backend of ['SQLite', 'D1', ...(url ? ['PostgreSQL'] : [])]) {
  test(
    'Tickets · ' +
      backend +
      ' serializes competing holds and reads only current slots',
    { timeout: 30000 },
    async (t) => {
      let db
      if (backend === 'PostgreSQL') {
        assert.ok(
          ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname),
        )
        db = database(url)
        t.after(() => db.close())
      } else if (backend === 'D1') db = localD1(t)
      const seller = Keypair.random(),
        a = Keypair.random(),
        b = Keypair.random()
      const merchant = seller.publicKey()
      paymentLedger(t, merchant, [a, b], now)
      const run = harness(t, db)
      const publish = async () =>
        (
          await proofs(run)(
            {
              action: 'publishEvent',
              merchant,
              requestId: key(),
              seller: 'Venue',
              title: 'Live',
              venue: 'Hall',
              eventDate: '2099-01-01',
              eventTime: '19:00',
              timeZone: 'Africa/Lagos',
              support: 'contact',
              tiers: [
                { name: 'A', price: '3', capacity: 1 },
                { name: 'B', price: '4', capacity: 1 },
              ],
            },
            seller,
          )
        ).body.id
      for (const sameBuyer of [true, false]) {
        const id = await publish()
        const prove = proofs(db ? harness(t, simultaneous(db)) : run)
        const book = (buyer, tier) =>
          prove(
            {
              action: 'reserveTicket',
              id,
              tier,
              buyer: buyer.publicKey(),
              requestId: key(),
            },
            buyer,
          )
        const results = await Promise.allSettled([
          book(a, 0),
          book(sameBuyer ? a : b, sameBuyer ? 1 : 0),
        ])
        assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
        assert.equal(
          results.find((r) => r.status === 'rejected').reason.httpStatus,
          409,
        )
        const { tiers } = (await run({ action: 'event', id })).body
        assert.equal(tiers[0].available + tiers[1].available, 1)
      }
      if (!db) return
      const id = await publish()
      const prefix = 'tk-' + digest(id).slice(0, 24) + '-0-0-'
      // Simulate pre-upgrade generations whose retention deadline has passed.
      for (let n = 1; n <= 120; n++) {
        const order = key()
        await writeOrder(
          db,
          {
            orders: [{ id: order, merchant, ref: prefix + n, terms: 'purged' }],
            crew: [
              {
                id: order,
                body: JSON.stringify({
                  id: order,
                  status: 'expired',
                  shares: [],
                  purged: true,
                }),
                activeSource: null,
                hash: null,
              },
            ],
            requests: [],
            archive: [],
            replaced: [],
            outbox: [],
          },
          0,
        )
      }
      for (const action of ['event', 'myTickets', 'reserveTicket']) {
        const rows = await readOrders(db, {
          action,
          id,
          buyer: a.publicKey(),
          requestId: key(),
        })
        assert.equal(rows.length, 2)
        assert.equal(JSON.parse(rows[1].payload).orders[0].ref, prefix + '120')
      }
      const reserve = (tier, buyer = a, requestId = key()) =>
        proofs(run)(
          {
            action: 'reserveTicket',
            id,
            tier,
            buyer: buyer.publicKey(),
            requestId,
          },
          buyer,
        )
      const requestId = key()
      const hold = (await reserve(0, a, requestId)).body
      const get = async () =>
        (await run({ action: 'get', id: hold.id, token: hold.leader })).body
      assert.equal((await get()).reference, prefix + '121')
      const later = Date.now() + 901000
      t.mock.method(Date, 'now', () => later)
      assert.notEqual((await reserve(1)).body.id, hold.id)
      assert.equal((await get()).status, 'expired')
      await reserve(0, b)
      // Even after the original slot has a new owner and the buyer has a
      // different live hold, the old request must not redirect to either.
      await assert.rejects(reserve(0, a, requestId), { httpStatus: 410 })
    },
  )
}

test('Tickets · SQLite and D1 use indexed generation seeks without a history sort', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(
    'CREATE TABLE crew(id TEXT PRIMARY KEY,body TEXT);CREATE TABLE crew_orders(id TEXT UNIQUE,merchant TEXT,ref TEXT);' +
      sqliteSlotIndex,
  )
  const plan = (q) => 'EXPLAIN QUERY PLAN ' + q
  const sqlite = db.prepare(plan(sqliteInventory)).all()
  const d1 = localD1(t).prepare(plan(d1Inventory)).all().results
  for (const rows of [sqlite, d1]) {
    const details = rows.map((r) => r.detail).join('\n')
    assert.match(
      details,
      /SEARCH crew_orders? USING INDEX crew_(local_)?ticket_slot .*<expr>=/,
    )
    assert.doesNotMatch(details, /TEMP B-TREE|SCAN crew/)
  }
})
