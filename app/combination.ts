import type { Leg } from './core'

export type Holding = {
  code: string
  issuer?: string
  available: string
  maxUsdc?: string
}
type Quote = (
  asset: Holding,
  amount: string,
) => Promise<{ amount: string; path?: Leg['path'] }>
export class QuoteUnavailable extends Error {}

// Probe in whole units before refining to fractional USDC. This finds exact
// boundaries such as 20 + 40 without a separate request per stroop bit.
function midpoint(low: bigint, high: bigint) {
  const mid = (low + high) / 2n
  for (let unit = 10000000n; unit > 1n; unit /= 10n) {
    const rounded = ((mid + unit / 2n) / unit) * unit
    if (rounded >= low && rounded <= high && high - low >= unit) return rounded
  }
  return mid
}

export async function planCombination(
  total: bigint,
  selected: Holding[],
  fee: bigint,
  quote: Quote,
  units: (s: string) => bigint,
  decimal: (n: bigint) => string,
  slippageBps = 0,
) {
  if (selected.length < 2 || selected.length > 3)
    throw Error('Select two or three assets.')
  const insufficient =
    'These assets cannot cover your share at the current rate. Change the selection or add funds.'
  if (total < BigInt(selected.length))
    throw Error('This share is too small to split further.')
  const bps = BigInt(Math.max(0, Math.min(1000, Math.trunc(slippageBps))))
  const liquidity =
    'No route found for this amount. Change the combination or try again later.'
  const direct = selected.find((h) => h.code === 'USDC')
  const converted = selected.length - Number(!!direct)
  if (
    !converted ||
    new Set(selected.map((h) => h.code + ':' + (h.issuer || ''))).size !==
      selected.length
  )
    throw Error('Select different assets.')
  const candidates = selected.map((h, index) => {
    const available = units(h.available) - (h.code === 'XLM' ? fee : 0n)
    if (available <= 0n)
      throw Error(
        'Insufficient available ' + h.code + ' after reserves and fees.',
      )
    const cash = h.code === 'USDC'
    return {
      h,
      index,
      available,
      cash,
      low: 1n,
      high: cash ? available : total,
      hint: h.maxUsdc ? units(h.maxUsdc) : 0n,
      failed: false,
    }
  })
  let noDepth = false
  // Each round must produce an exact split within the known feasible bounds.
  // Try constrained legs first and move the difference onto the others.
  // The strict-send estimate is only a hint. Every allocation is verified
  // with an exact strict-receive quote, including the final round.
  for (let round = 0; round < 10; round++) {
    let remaining = total
    const ordered = [...candidates].sort(
      (a, b) =>
        Number(b.failed) - Number(a.failed) ||
        Number(b.cash) - Number(a.cash) ||
        Number(!!b.hint) - Number(!!a.hint),
    )
    const targets = new Array<bigint>(selected.length)
    for (const [i, c] of ordered.entries()) {
      const later = ordered.slice(i + 1)
      const minimum = remaining - later.reduce((s, l) => s + l.high, 0n)
      const maximum = remaining - later.reduce((s, l) => s + l.low, 0n)
      const low = minimum > c.low ? minimum : c.low
      const high = maximum < c.high ? maximum : c.high
      if (high < low) throw Error(noDepth ? liquidity : insufficient)
      let target = remaining / BigInt(later.length + 1)
      if (c.failed)
        target = c.hint >= low && c.hint <= high ? c.hint : midpoint(low, high)
      else if (c.cash && c.available < total) target = c.available
      else if (c.hint && c.hint < target) target = c.hint
      if (target < low) target = low
      if (target > high) target = high
      targets[c.index] = target
      remaining -= target
    }
    if (remaining) throw Error(insufficient)
    const legs = await Promise.all(
      candidates.map(async (c) => {
        const { h, available, index } = c
        const asset = h.code,
          target = targets[index],
          amount = decimal(target)
        if (c.cash) return { asset, amount }
        let offer
        try {
          offer = await quote(h, amount)
        } catch (error) {
          if (error instanceof QuoteUnavailable) throw error
          noDepth = true
          c.failed = true
          c.high = target - 1n
          c.hint = 0n
          return null
        }
        const cost = units(offer.amount)
        if (cost <= 0n) throw Error('Invalid ' + asset + ' quote.')
        if (cost > available) {
          c.failed = true
          c.high = target - 1n
          c.hint = (target * available) / cost
          return null
        }
        c.low = target
        c.failed = false
        c.hint = 0n
        const buffered = cost + (cost * bps + 9999n) / 10000n
        return {
          asset,
          amount,
          cap: decimal(buffered < available ? buffered : available),
          ...(h.issuer ? { assetIssuer: h.issuer } : {}),
          ...(offer.path?.length ? { path: offer.path } : {}),
        }
      }),
    )
    if (legs.every((leg) => leg !== null)) return legs
  }
  throw Error(noDepth ? liquidity : insufficient)
}
