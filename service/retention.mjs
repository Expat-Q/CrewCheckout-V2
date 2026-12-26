// Settlement, replay prevention and delivery obligations take precedence over cleanup.
// Never erase a previous attempt's terms or any order with a payment hash.
const day = 86400
export function retention(o) {
  if (
    !o.attempt ||
    o.hash ||
    o.purged ||
    o.escalated ||
    o.ledger ||
    o.unsigned ||
    o.retentionDone ||
    !['expired', 'cancelled'].includes(o.status)
  )
    return
  const closed =
    o.status === 'cancelled' ? (o.cancelledAt ?? o.expires) : o.expires
  if (!Number.isSafeInteger(closed)) return
  const unused =
    o.status === 'expired' &&
    o.attempt === 1 &&
    (!o.shares.length || o.hasActivity === false) &&
    !o.hasActivity &&
    o.shares.every((s) => !s.address && !s.signed && !s.needsChange)
  return { at: closed + (unused ? 7 : 30) * day, unused }
}
