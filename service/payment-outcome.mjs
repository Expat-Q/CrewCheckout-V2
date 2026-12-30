// Only use for envelopes already matched to the expected classic payments.
// A missing or contradictory outcome cannot release a pending reservation.
export function paymentOutcome(result, innerHash, feeBump, operationCount) {
  if (feeBump) {
    const success = result?.tx_fee_bump_inner_success
    const pair = success ?? result?.tx_fee_bump_inner_failed
    if (!pair || pair.transaction_hash !== innerHash) return null
    result = pair.result?.result
    if (!!success !== !!result?.tx_success) return null
  }
  // Non-operation failures decoded by the SDK are void union arms.
  if (typeof result === 'string' && result.startsWith('tx_')) return 'failed'
  const operations = result?.tx_success ?? result?.tx_failed
  if (!Array.isArray(operations) || operations.length !== operationCount)
    return null
  const paid = operations.every((op) => op.op_inner?.payment === 'success')
  if (result.tx_success && paid) return 'settled'
  if (result.tx_failed && !paid) return 'failed'
  return null
}
