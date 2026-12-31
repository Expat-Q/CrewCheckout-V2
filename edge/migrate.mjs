// Offline import into an empty, private database. No network access. The
// old database and all backups remain intact. Never bypass a key mismatch.
import { DatabaseSync } from 'node:sqlite'
import { openSync, closeSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkKey, writeOrder, digest } from './storage.mjs'
import { createHmac } from 'node:crypto'

export async function importSnapshot(state, target, key) {
  if (!state || state.key !== key || !key || !state.data?.crew)
    throw Error('Verify original key and snapshot.')
  const DB = {
    prepare(query) {
      const s = target.prepare(query)
      function stmt(...params) {
        return {
          bind: stmt,
          first: () => s.get(...params),
          run: () => ({ meta: s.run(...params) }),
        }
      }
      return stmt()
    },
  }
  target.exec('BEGIN IMMEDIATE')
  try {
    if (await checkKey({ DB, CREW_ORDER_KEY: key }))
      throw Error('Target must be empty.')
    const data = state.data
    for (const row of data.crew) {
      const id = row.id
      const admin = createHmac('sha256', Buffer.from(key, 'hex'))
        .update('owner/' + id)
        .digest('base64url')
        .slice(0, 32)
      if (JSON.parse(row.auth)[0] !== digest(admin))
        throw Error('Owner key mismatch.')
      const order = Object.fromEntries(
        Object.entries(data).map(([k, list]) => [
          k,
          list.filter((x) => x.id === id),
        ]),
      )
      if (
        order.orders.length !== 1 ||
        order.crew.length !== 1 ||
        JSON.parse(row.body).id !== id
      )
        throw Error('Invalid legacy order.')
      await writeOrder(DB, order, 0)
    }
    for (const list of Object.values(data))
      if (list.some((x) => !data.crew.some((r) => r.id === x.id)))
        throw Error('Orphaned order record.')
    if (target.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw Error('DB integrity check failed.')
    target.exec('COMMIT')
    return data.crew.length
  } catch (e) {
    target.exec('ROLLBACK')
    throw e
  }
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const [source, dest] = process.argv.slice(2)
  if (!source || !dest)
    throw Error('Supply legacy SQLite source and new SQLite output path.')
  const legacy = new DatabaseSync(source, { readOnly: true })
  const row = legacy.prepare('SELECT payload FROM checkout WHERE id=1').get()
  legacy.close()
  if (!row) throw Error('No legacy data.')
  closeSync(openSync(dest, 'wx', 0o600))
  const target = new DatabaseSync(dest)
  try {
    for (const file of [
      '0000_checkout.sql',
      '0001_orders.sql',
      '0002_payer_activity.sql',
      '0003_ticket_inventory.sql',
    ])
      target.exec(
        readFileSync(new URL('./drizzle/' + file, import.meta.url), 'utf8'),
      )
    console.log(
      'Orders migrated',
      await importSnapshot(
        JSON.parse(row.payload),
        target,
        process.env.CREW_ORDER_KEY,
      ),
    )
  } finally {
    target.close()
  }
}
