import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

export function localD1(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const file of [
    '0000_checkout',
    '0001_orders',
    '0002_payer_activity',
    '0003_ticket_inventory',
  ])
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
