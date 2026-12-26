import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import pg from 'pg'

// Only the fixed statements from edge/storage.mjs and edge/worker.mjs use this adapter.
function translate(query) {
  let index = 0
  return query
    .replace(
      'INSERT OR IGNORE INTO crew_meta(id,fingerprint) VALUES(1,?)',
      'INSERT INTO crew_meta(id,fingerprint) VALUES(1,?) ON CONFLICT(id) DO NOTHING',
    )
    .replace(
      "json_extract(payload,'$.orders[0].terms')",
      "(payload::json #>> '{orders,0,terms}')",
    )
    .replace(
      'SET used=used+1 WHERE used<?',
      'SET used=crew_budget.used+1 WHERE crew_budget.used<?',
    )
    .replaceAll('?', () => '$' + ++index)
}

export function database(url) {
  const endpoint = new URL(url)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))
    endpoint.searchParams.set('sslmode', 'verify-full')
  const pool = new pg.Pool({
    connectionString: endpoint.href,
    max: 3,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true,
    // D1 returns numbers for epoch timestamps and COUNT, including zero.
    types: {
      getTypeParser(oid, format) {
        if (oid === pg.types.builtins.INT8 && format !== 'binary') return Number
        return pg.types.getTypeParser(oid, format)
      },
    },
  })
  pool.on('error', () => console.error('Idle PostgreSQL connection lost'))
  let ready
  async function install() {
    const { rows } = await pool.query(
      "SELECT to_regclass('crew_schema_v1') IS NOT NULL AS installed",
    )
    if (rows[0].installed) return
    const schema = await readFile(
      join(process.cwd(), 'postgres/schema.sql'),
      'utf8',
    )
    await pool.query(schema)
  }

  function prepare(query, values = []) {
    async function execute() {
      ready ??= install().catch((error) => {
        ready = undefined
        throw error
      })
      await ready
      try {
        return await pool.query(translate(query), values)
      } catch (error) {
        if (error.code !== '23505') throw error
        const field =
          error.constraint === 'crew_order_source_key'
            ? 'crew_order.source'
            : error.table
        throw new Error('UNIQUE constraint failed: ' + field, { cause: error })
      }
    }
    return {
      bind: (...args) => prepare(query, args),
      first: async () => (await execute()).rows[0] ?? null,
      all: async () => ({ results: (await execute()).rows }),
      run: async () => ({
        success: true,
        meta: { changes: (await execute()).rowCount },
      }),
    }
  }
  return { prepare, close: () => pool.end() }
}
