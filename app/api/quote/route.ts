import { canUsePayments, unavailable } from '../../../service/deployment.mjs'
import { pilotLimits } from '../../../service/pilot-limits.mjs'
import { quoteRoute } from '../../../service/stellar.mjs'
import { StrKey } from '@stellar/stellar-sdk/base'
import { runWithNetwork } from '../../../service/network.mjs'
export const runtime = 'nodejs'
const permit = pilotLimits({ quote: 120 })
export async function GET(req: Request) {
  if (!canUsePayments()) return unavailable()
  return runWithNetwork(req, async () => {
    const site = req.headers.get('sec-fetch-site')
    if (site && site !== 'same-origin' && site !== 'none')
      return Response.json(
        { error: 'Open the original checkout link.' },
        { status: 403 },
      )
    const params = new URL(req.url).searchParams
    const amount = params.get('amount') || ''
    const rawAsset = params.get('asset') || 'XLM'
    const issuer = params.get('issuer') || undefined
    const asset = /^[A-Za-z0-9]{1,12}$/.test(rawAsset) ? rawAsset : 'XLM'
    if (issuer && !StrKey.isValidEd25519PublicKey(issuer))
      return Response.json({ error: 'Invalid asset issuer.' }, { status: 400 })
    if (!/^(0|[1-9]\d{0,11})(\.\d{1,7})?$/.test(amount) || Number(amount) <= 0)
      return Response.json({ error: 'Enter a valid amount.' }, { status: 400 })
    const budget = permit('quote', req)
    if (!budget.allowed)
      return Response.json(
        { error: 'Too many requests. Try again in a minute.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(60 - (Math.floor(Date.now() / 1000) % 60)),
            'Cache-Control': 'no-store',
          },
        },
      )
    const headers = new Headers({ 'Cache-Control': 'no-store' })
    if (budget.cookie) headers.set('Set-Cookie', budget.cookie)
    try {
      return Response.json(await quoteRoute(amount, asset, issuer), {
        headers,
      })
    } catch (error) {
      if ((error as { retryable?: boolean })?.retryable)
        return Response.json(
          { error: 'Quotes are temporarily unavailable. Try again shortly.' },
          { status: 503, headers },
        )
      return Response.json(
        {
          error: 'No ' + asset + ' quote available. Try again or use USDC.',
        },
        { status: 422, headers },
      )
    }
  })
}
