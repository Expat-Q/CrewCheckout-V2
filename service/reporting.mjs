// One row per merchant, independent of the history page. Keep money as integer
// parts throughout so neither SQLite REAL nor JavaScript Number rounds a stroop.
export function summaryQuery(dialect = 'local') {
  const pg = dialect === 'postgres'
  const source =
    dialect === 'local'
      ? "SELECT c.body FROM crew c JOIN crew_orders m ON m.id=c.id WHERE m.merchant=? AND m.terms!='purged'"
      : pg
        ? "SELECT (payload::json #>> '{crew,0,body}')::json AS body FROM crew_order WHERE network=? AND merchant=? AND (payload::json #>> '{orders,0,terms}')!='purged'"
        : "SELECT json_extract(payload,'$.crew[0].body') AS body FROM crew_order WHERE network=? AND merchant=? AND json_extract(payload,'$.orders[0].terms')!='purged'"
  const field = (key) =>
    pg
      ? "(body #>> '{" + key.replaceAll('.', ',') + "}')"
      : "json_extract(body,'$." + key + "')"
  const flag = (key) =>
    'coalesce(' + field(key) + (pg ? ",'false')='true'" : ',0)=1')
  const parts = (key) => {
    const whole = pg
      ? 'split_part(' + key + ",'.',1)"
      : 'substr(' + key + ',1,instr(' + key + "||'.','.')-1)"
    const fraction = pg
      ? 'split_part(' + key + ",'.',2)"
      : 'substr(' + key + ',instr(' + key + "||'.','.')+1)"
    return `CAST(${whole} AS bigint) AS ${key}_whole,
        CAST(substr(${fraction}||'0000000',1,7) AS bigint) AS ${key}_frac`
  }
  const amount = (name) =>
    ['whole', 'frac']
      .map(
        (part) =>
          `CAST(coalesce(sum(${name}_${part}) FILTER (WHERE status='settled'),0) AS text) AS ${name}_${part}`,
      )
      .join(', ')
  return `WITH orders AS (${source}), fields AS (
      SELECT ${field('status')} AS status, ${field('hash')} AS hash,
        ${field('total')} AS gross, coalesce(${field('refunded')},'0') AS returned,
        ${flag('escalated')} AS escalated, ${flag('delivered')} AS delivered,
        coalesce(${field('refund.status')},'') AS refund_status,
        CAST(coalesce(${field('maxTime')},${field('expires')}) AS bigint) AS deadline
      FROM orders
    ), facts AS (
      SELECT *, ${parts('gross')}, ${parts('returned')},
        status IN ('allocating','open','signing') AND deadline>? AS active
      FROM fields
    )
    SELECT ${amount('gross')}, ${amount('returned')},
      count(*) FILTER (WHERE status='settled') AS confirmed,
      count(*) FILTER (WHERE status='pending' OR (hash IS NOT NULL AND
        (status IN ('expired','cancelled') OR (status IN ('allocating','open','signing') AND NOT active)))) AS pending,
      count(*) FILTER (WHERE escalated) AS review,
      count(*) FILTER (WHERE status='settled' AND NOT delivered AND refund_status NOT IN ('ready','pending')
        AND (gross_whole<>returned_whole OR gross_frac<>returned_frac)) AS undelivered,
      count(*) FILTER (WHERE status='settled' AND delivered) AS completed,
      count(*) FILTER (WHERE active) AS active_count,
      count(*) FILTER (WHERE active AND deadline<=?) AS expiring
    FROM facts`
}

export function formatSummary(row, updatedAt) {
  const total = (key) =>
    BigInt(row[key + '_whole']) * 10000000n + BigInt(row[key + '_frac'])
  const decimal = (n) =>
    n / 10000000n + '.' + String(n % 10000000n).padStart(7, '0')
  const money = (n) => decimal(n).replace(/0+$/, '').replace(/\.$/, '')
  const gross = total('gross'),
    returned = total('returned')
  return {
    confirmedCount: row.confirmed,
    confirmedUsdc: money(gross),
    refundedUsdc: money(returned),
    netUsdc: money(gross - returned),
    awaitingConfirmation: row.pending,
    needsReview: row.review,
    awaitingDelivery: row.undelivered,
    activeLinks: row.active_count,
    expiringSoon: row.expiring,
    completed: row.completed,
    updatedAt,
  }
}

// Checkout permits one to five independent payers. Fixed expressions match
// the payer indexes exactly and cannot match merchant or invitation fields.
export const slots = [0, 1, 2, 3, 4]
export const payerPath = (i, hosted = false) =>
  'json_extract(' +
  (hosted ? "json_extract(payload,'$.crew[0].body')" : 'body') +
  ",'$.shares[" +
  i +
  "].address')"
