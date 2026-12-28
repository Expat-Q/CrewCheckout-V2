import { canUsePayments, unavailable } from '../../../service/deployment.mjs'
import { merchantCheck, payerCheck } from '../../../service/stellar.mjs'
import { pilotLimits } from '../../../service/pilot-limits.mjs'
import { units } from '../../../prototype/signatures.mjs'
import { runWithNetwork } from '../../../service/network.mjs'
export const runtime = 'nodejs'
const permit = pilotLimits({ readiness: 120 })
// A read-only snapshot. No order, invitation, challenge or secret is required.
export async function POST(req: Request) {
  if (!canUsePayments()) return unavailable()
  return runWithNetwork(req, async () => {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' })
  const fail = (error: string, status: number) =>
    Response.json({ error }, { headers, status })
  const host = req.headers.get('host')
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  if (
    !host ||
    !origin ||
    !['http://' + host, 'https://' + host].includes(origin) ||
    (site && site !== 'same-origin')
  )
    return fail('Open the original checkout link.', 403)
  if (req.headers.get('content-type') !== 'application/json')
    return fail('Invalid check.', 415)
  const budget = permit('readiness', req)
  if (!budget.allowed)
    return fail('Too many checks. Try again in a minute.', 429)
  if (budget.cookie) headers.set('set-cookie', budget.cookie)
  let data
  try {
    const reader = req.body?.getReader()
    if (!reader) throw Error()
    let size = 0,
      raw = ''
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if ((size += value.length) > 768) {
        await reader.cancel()
        throw Error()
      }
      raw += decoder.decode(value, { stream: true })
    }
    data = JSON.parse(raw + decoder.decode())
    if (
      typeof data.amount !== 'string' ||
      units(data.amount) <= 0n ||
      typeof data.address !== 'string'
    )
      throw Error()
    if (data.asset !== 'receive') {
      if (
        typeof data.asset !== 'string' ||
        !/^[A-Za-z0-9]{1,12}$/.test(data.asset) ||
        !Number.isInteger(data.count) ||
        data.count < 1 ||
        data.count > 5 ||
        !Number.isInteger(data.index) ||
        data.index < 0 ||
        data.index >= data.count ||
        typeof data.merchant !== 'string'
      )
        throw Error()
      if (
        data.asset !== 'USDC' &&
        (typeof data.cap !== 'string' || units(data.cap) <= 0n)
      )
        throw Error()
    }
  } catch {
    return fail('Check your address and amount.', 400)
  }
  try {
    const { address, asset, assetIssuer, amount, cap, index, count, merchant } =
      data
    if (asset === 'receive') await merchantCheck(address, amount)
    else {
      const shares = Array.from({ length: count }, (_, i) =>
        i === index ? { address, asset, assetIssuer, amount, cap } : {},
      )
      await payerCheck({ shares, merchant }, index)
    }
    return Response.json({ ok: true }, { headers })
  } catch (e) {
    const error = e as { publicMessage?: string; retryable?: boolean }
    return fail(
      error.publicMessage || 'Could not check network. Try again.',
      error.retryable ? 503 : 422,
    )
  }
  })
}
