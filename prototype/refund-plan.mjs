// Shared by the review screen and server. Every quantity is an integer number
// of stroops until formatting, including the rounding remainder.
export function refundUnits(value) {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d{0,11})(\.\d{1,7})?$/.test(value)
  )
    throw Error('Enter a USDC amount with up to seven decimal places.')
  const [whole, fraction = ''] = value.split('.')
  const n = BigInt(whole + fraction.padEnd(7, '0'))
  if (n > 9223372036854775807n) throw Error('Amount out of range.')
  return n
}
export function formatRefund(n) {
  return n / 10000000n + '.' + String(n % 10000000n).padStart(7, '0')
}
export function refundPlan(shares, amount) {
  const remaining = shares.map(
    (s) => refundUnits(s.amount) - refundUnits(s.refunded ?? '0'),
  )
  const total = remaining.reduce((a, b) => a + b, 0n)
  const request = refundUnits(amount)
  if (request <= 0n || request > total || remaining.some((n) => n < 0n))
    throw Error('Enter an amount within the remaining refundable balance.')
  const parts = remaining.map((n) => (n * request) / total)
  let extra = request - parts.reduce((a, b) => a + b, 0n)
  const rank = remaining
    .map((n, i) => ({ i, remainder: (n * request) % total }))
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.i - b.i
        : a.remainder > b.remainder
          ? -1
          : 1,
    )
  for (let i = 0; extra > 0n; i++, extra--) parts[rank[i].i]++
  return parts.map(formatRefund)
}
