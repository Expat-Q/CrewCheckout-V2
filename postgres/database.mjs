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
  async function installBase() {
    const { rows } = await pool.query(
      "SELECT to_regclass('crew_schema_v3') IS NOT NULL AS v3, to_regclass('crew_schema_v1') IS NOT NULL AS v1",
    )
    if (rows[0].v3) return
    if (rows[0].v1) {
      // Idempotent v1/v2 -> v3 upgrade: ensures identical columns, constraints,
      // network-prefixed claim trigger, and migrated legacy claims as a fresh install.
      await pool.query(`
        SELECT pg_advisory_xact_lock(720941453);
        ALTER TABLE crew_order ADD COLUMN IF NOT EXISTS network text NOT NULL DEFAULT 'testnet';
        ALTER TABLE crew_order DROP CONSTRAINT IF EXISTS crew_order_source_key;
        ALTER TABLE crew_order DROP CONSTRAINT IF EXISTS crew_order_merchant_ref_key;
        CREATE UNIQUE INDEX IF NOT EXISTS crew_order_network_source_key ON crew_order(network, source) WHERE source IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS crew_order_network_merchant_ref_key ON crew_order(network, merchant, ref);
        CREATE INDEX IF NOT EXISTS crew_due_net ON crew_order(network, due);
        CREATE INDEX IF NOT EXISTS crew_stale_net ON crew_order(network, stale);
        CREATE INDEX IF NOT EXISTS crew_history_net ON crew_order(network, merchant, rowid DESC);

        -- Prefix legacy unprefixed merchant/request claims with their order's network.
        INSERT INTO crew_claim(claim, owner)
          SELECT o.network || '/' || c.claim, c.owner
          FROM crew_claim c
          JOIN crew_order o ON o.id = c.owner
          WHERE c.claim LIKE 'G%/%'
            AND c.claim NOT LIKE 'testnet/%'
            AND c.claim NOT LIKE 'mainnet/%'
        ON CONFLICT (claim) DO NOTHING;

        DELETE FROM crew_claim
          WHERE claim LIKE 'G%/%'
            AND claim NOT LIKE 'testnet/%'
            AND claim NOT LIKE 'mainnet/%';

        CREATE OR REPLACE FUNCTION crew_claim_order() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE
          journal json := NEW.payload::json;
          previous json;
          previous_count integer := 0;
          payment text := journal #>> '{crew,0,hash}';
        BEGIN
          IF TG_OP = 'UPDATE' THEN
            previous := OLD.payload::json;
            previous_count := coalesce(json_array_length(previous -> 'requests'), 0);
          ELSE
            INSERT INTO crew_claim(claim, owner)
              SELECT item ->> 'hash', NEW.id FROM json_array_elements(journal -> 'archive') AS item
              WHERE item ->> 'hash' IS NOT NULL;
          END IF;

          INSERT INTO crew_claim(claim, owner)
            SELECT NEW.network || '/' || NEW.merchant || '/' || (item ->> 'request'), NEW.id
            FROM json_array_elements(journal -> 'requests') WITH ORDINALITY AS requests(item, position_no)
            WHERE position_no > previous_count;

          IF payment IS NOT NULL AND (previous #>> '{crew,0,hash}') IS NULL THEN
            INSERT INTO crew_claim(claim, owner) VALUES(payment, NEW.id);
          END IF;
          RETURN NEW;
        END;
        $$;

        CREATE TABLE IF NOT EXISTS crew_schema_v2 (installed_at timestamptz PRIMARY KEY);
        INSERT INTO crew_schema_v2 SELECT now() WHERE NOT EXISTS (SELECT FROM crew_schema_v2);
        CREATE TABLE IF NOT EXISTS crew_schema_v3 (installed_at timestamptz PRIMARY KEY);
        INSERT INTO crew_schema_v3 SELECT now() WHERE NOT EXISTS (SELECT FROM crew_schema_v3);
      `)
      return
    }
    const schema = await readFile(
      join(process.cwd(), 'postgres/schema.sql'),
      'utf8',
    )
    await pool.query(schema)
  }

  async function install() {
    await installBase()
    const { rows } = await pool.query(
      `SELECT to_regclass('crew_payer_shares') IS NOT NULL AS installed,
              to_regclass('crew_ticket_buyer') IS NOT NULL AS tickets`,
    )
    if (!rows[0].installed)
      await pool.query(`
      SELECT pg_advisory_xact_lock(720941454);
      CREATE INDEX IF NOT EXISTS crew_payer_shares ON crew_order USING gin
        (((payload::json #>> '{crew,0,body}')::jsonb -> 'shares') jsonb_path_ops);
    `)
    if (!rows[0].tickets)
      await pool.query(`
      SELECT pg_advisory_xact_lock(720941455);
      CREATE INDEX IF NOT EXISTS crew_ticket_slot ON crew_order(
        network,merchant,rtrim(ref,'0123456789'),
        CAST(substr(ref,length(rtrim(ref,'0123456789'))+1) AS numeric) DESC
      ) WHERE ref ~ '^tk-[0-9a-f]{24}-[0-4]-[0-9]{1,2}-[0-9]+$';
      CREATE UNIQUE INDEX IF NOT EXISTS crew_ticket_buyer ON crew_order(
        network,
        (((payload::json #>> '{crew,0,body}')::json ->> 'eventId')),
        (((payload::json #>> '{crew,0,body}')::json ->> 'ticketBuyer'))
      ) WHERE (payload::json #>> '{crew,0,body}')::json ->> 'ticketGeneration' IS NOT NULL
        AND (payload::json #>> '{crew,0,body}')::json ->> 'status' NOT IN ('settled','failed','unpaid')
        AND ((payload::json #>> '{crew,0,body}')::json ->> 'status' NOT IN ('expired','cancelled')
          OR payload::json #>> '{crew,0,hash}' IS NOT NULL);
    `)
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
          error.constraint === 'crew_order_source_key' ||
          error.constraint === 'crew_order_network_source_key'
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
  return { dialect: 'postgres', prepare, close: () => pool.end() }
}
