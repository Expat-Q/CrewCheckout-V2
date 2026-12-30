import type { Leg } from './core'

export type Holding = { code: string; issuer?: string; available: string }
type Quote = (
  asset: Holding,
  amount: string,
) => Promise<{ amount: string; path?: Leg['path'] }>
// Integer-only arithmetic. A quote for the entire remainder gives a conservative
// starting split. Always request a fresh strict-receive quote for the actual leg.
export async function planCombination(
  total: bigint,
  selected: Holding[],
  fee: bigint,
  quote: Quote,
  units: (s: string) => bigint,
  decimal: (n: bigint) => string,
) {
  if (selected.length < 2 || selected.length > 3)
    throw Error('Select two or three assets.')
  const insufficient =
    'These assets cannot cover your share at the current rate. Change the selection or add funds.'
  if (total < BigInt(selected.length))
    throw Error('This share is too small to split further.')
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
  const candidates = await Promise.all(
    selected.map(async (h) => {
      const available = units(h.available) - (h.code === 'XLM' ? fee : 0n)
      if (available <= 0n)
        throw Error(
          'Insufficient available ' + h.code + ' after reserves and fees.',
        )
      if (h.code === 'USDC') return { h, available, capacity: available }
      const offer = await quote(h, decimal(remainder))
      const price = units(offer.amount)
      if (!price) throw Error('Invalid ' + h.code + ' quote.')
      const capacity = (available * remainder) / price
      if (!capacity)
        throw Error('Too little ' + h.code + ' to contribute. Deselect it.')
      return { h, available, capacity, offer }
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
      return {
        asset,
        amount,
        cap: decimal(cost),
        ...(h.issuer ? { assetIssuer: h.issuer } : {}),
        ...(final.path?.length ? { path: final.path } : {}),
      }
    }),
  )
}
