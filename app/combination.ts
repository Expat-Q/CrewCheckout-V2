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
// Integer-only arithmetic. Uses per-asset maxUsdc (from strict-send) when
// available or falls back to a proportional probe so shallow books do not
// falsely reject valid multi-asset splits. Always requests a fresh
// strict-receive quote for the actual leg size.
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
  // Reserve at least one unit for each selected asset. The smallest usable
  // routes constrain the split first, even if they come last in the wallet.
  const direct = selected.find((h) => h.code === 'USDC')
  const directBalance = direct ? units(direct.available) : 0n
  const initialDirect = direct
    ? directBalance >= total
      ? total / BigInt(selected.length)
      : directBalance
    : 0n
  const remainder = total - initialDirect
  const nonDirectCount = BigInt(selected.filter((h) => h.code !== 'USDC').length)
  const candidates = await Promise.all(
    selected.map(async (h) => {
      const available = units(h.available) - (h.code === 'XLM' ? fee : 0n)
      if (available <= 0n)
        throw Error(
          'Insufficient available ' + h.code + ' after reserves and fees.',
        )
      if (h.code === 'USDC') return { h, available, capacity: available }
      // Effective spendable budget for quoting after reserving slippage headroom
      const effectiveAvail =
        bps > 0n ? (available * 10000n) / (10000n + bps) : available
      if (h.maxUsdc && units(h.maxUsdc) > 0n) {
        const rawCap = units(h.maxUsdc)
        const totalAvail = units(h.available)
        const feeAdjusted =
          totalAvail > 0n ? (rawCap * effectiveAvail) / totalAvail : 0n
        if (!feeAdjusted)
          throw Error('Too little ' + h.code + ' to contribute. Deselect it.')
        return { h, available, capacity: feeAdjusted, offer: undefined }
      }
      let probe = remainder
      let offer
      try {
        offer = await quote(h, decimal(probe))
      } catch {
        // Shallow DEX book cannot cover full remainder; probe equal non-USDC slice
        probe = remainder / (nonDirectCount > 0n ? nonDirectCount : 1n)
        if (probe <= 0n) probe = 1n
        offer = await quote(h, decimal(probe))
      }
      const price = units(offer.amount)
      if (!price) throw Error('Invalid ' + h.code + ' quote.')
      const capacity = (effectiveAvail * probe) / price
      if (!capacity)
        throw Error('Too little ' + h.code + ' to contribute. Deselect it.')
      return {
        h,
        available,
        capacity,
        offer: probe === remainder ? offer : undefined,
      }
    }),
  )
  let remaining = total
  const allocations = candidates.map(({ h, capacity }, i) => {
    const later = candidates.slice(i + 1)
    const minimum = remaining - later.reduce((n, v) => n + v.capacity, 0n)
    const ceiling = remaining - BigInt(later.length)
    const preferred =
      h.code === 'USDC' ? initialDirect : remaining / BigInt(later.length + 1)
    let target = preferred > minimum ? preferred : minimum
    if (target > capacity) target = capacity
    if (target > ceiling) target = ceiling
    if (target <= 0n || target < minimum) throw Error(insufficient)
    remaining -= target
    return target
  })
  if (remaining) throw Error(insufficient)
  return Promise.all(
    candidates.map(async ({ h, available, offer }, i) => {
      const asset = h.code,
        target = allocations[i],
        amount = decimal(target)
      if (asset === 'USDC') return { asset, amount }
      const final =
        target === remainder && offer ? offer : await quote(h, amount)
      const cost = units(final.amount)
      if (!cost || cost > available) throw Error(insufficient)
      let capStroops =
        bps > 0n ? cost + (cost * bps + 9999n) / 10000n : cost
      if (capStroops > available) capStroops = available
      return {
        asset,
        amount,
        cap: decimal(capStroops),
        ...(h.issuer ? { assetIssuer: h.issuer } : {}),
        ...(final.path?.length ? { path: final.path } : {}),
      }
    }),
  )
}
