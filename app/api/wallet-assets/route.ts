import { StrKey } from '@stellar/stellar-sdk/base'
import { canUsePayments, unavailable } from '../../../service/deployment.mjs'
import { getNetwork, runWithNetwork } from '../../../service/network.mjs'
import { units } from '../../../prototype/signatures.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type HorizonBalance = {
  asset_type: string
  asset_code?: string
  asset_issuer?: string
  balance: string
  is_authorized?: boolean
  selling_liabilities?: string
  buying_liabilities?: string
  limit?: string
}

type HorizonPath = {
  source_asset_type: string
  source_asset_code?: string
  source_asset_issuer?: string
  source_amount: string
  destination_amount: string
  destination_asset_code: string
  destination_asset_issuer: string
  path: Array<{
    asset_type: string
    asset_code?: string
    asset_issuer?: string
  }>
}

export async function GET(req: Request) {
  if (!canUsePayments()) return unavailable()
  return runWithNetwork(req, async () => {
    const site = req.headers.get('sec-fetch-site')
    if (site && site !== 'same-origin' && site !== 'none')
      return Response.json({ error: 'Forbidden.' }, { status: 403 })

    const params = new URL(req.url).searchParams
    const address = params.get('address') || ''
    const amount = params.get('amount') || ''
    if (
      !StrKey.isValidEd25519PublicKey(address) ||
      !/^(0|[1-9]\d{0,11})(\.\d{1,7})?$/.test(amount) ||
      units(amount) <= 0n
    )
      return Response.json(
        { error: 'Valid Stellar address and amount required.' },
        { status: 400 },
      )

    const net = getNetwork()
    const headers = { 'Cache-Control': 'no-store' }
    const destAmount =
      units(amount) / 10000000n +
      '.' +
      String(units(amount) % 10000000n).padStart(7, '0')

    try {
      const receive = (value: string) =>
        fetch(
          net.horizonUrl +
            '/paths/strict-receive?' +
            new URLSearchParams({
              source_account: address,
              destination_asset_type: 'credit_alphanum4',
              destination_asset_code: 'USDC',
              destination_asset_issuer: net.usdcIssuer,
              destination_amount: value,
            }),
          {
            cache: 'no-store',
            redirect: 'manual',
            signal: AbortSignal.timeout(8000),
          },
        )
      const [accRes, pathRes, ledgerRes] = await Promise.all([
        fetch(net.horizonUrl + '/accounts/' + address, {
          cache: 'no-store',
          redirect: 'manual',
          signal: AbortSignal.timeout(10000),
        }),
        receive(destAmount).catch(() => null),
        fetch(net.horizonUrl + '/ledgers?order=desc&limit=1', {
          cache: 'no-store',
          redirect: 'manual',
          signal: AbortSignal.timeout(10000),
        }).catch(() => null),
      ])

      if (!accRes.ok) return Response.json({ assets: [] }, { headers })

      const account = (await accRes.json()) as {
        balances?: HorizonBalance[]
        data?: Record<string, string>
        subentry_count: number
        num_sponsoring: number
        num_sponsored: number
      }
      const reserve = ledgerRes?.ok
        ? (await ledgerRes.json())._embedded?.records?.[0]
            ?.base_reserve_in_stroops
        : undefined
      const value = (s?: string) => (!s || /^0(\.0+)?$/.test(s) ? 0n : units(s))
      const balances = account.balances || []
      const usdc = balances.find(
        (b) => b.asset_code === 'USDC' && b.asset_issuer === net.usdcIssuer,
      )
      const refundReadiness =
        account.data?.['config.memo_required'] === 'MQ=='
          ? 'memo'
          : !usdc?.is_authorized
            ? 'trustline'
            : value(usdc.limit) -
                  value(usdc.balance) -
                  value(usdc.buying_liabilities) <
                units(amount)
              ? 'limit'
              : 'ready'
      const validRoute = (r: HorizonPath) =>
        r.destination_asset_code === 'USDC' &&
        r.destination_asset_issuer === net.usdcIssuer &&
        Array.isArray(r.path) &&
        r.path.length <= (r.source_asset_type === 'native' ? 0 : 5)
      const pathsData = pathRes?.ok
        ? ((await pathRes.json()) as {
            _embedded?: { records?: HorizonPath[] }
          })
        : {}
      const records = pathsData._embedded?.records || []

      // Map best (lowest source_amount) strict-receive route per held asset.
      const bestRoute = new Map<string, HorizonPath>()
      for (const r of records) {
        if (!validRoute(r) || units(r.destination_amount) !== units(amount))
          continue
        const key =
          r.source_asset_type === 'native'
            ? 'native'
            : r.source_asset_code + ':' + r.source_asset_issuer
        const prev = bestRoute.get(key)
        if (!prev || units(r.source_amount) < units(prev.source_amount))
          bestRoute.set(key, r)
      }

      const assets: Array<{
        code: string
        issuer?: string
        balance: string
        available: string
        direct: boolean
        estimate?: string
        maxUsdc?: string
        path?: HorizonPath['path']
      }> = []

      const partialProbes: Array<{
        assetType: string
        code: string
        issuer?: string
        balance: string
        available: string
        isNative: boolean
      }> = []

      for (const b of balances) {
        if (b.asset_type === 'liquidity_pool_shares') continue
        let spendable = value(b.balance) - value(b.selling_liabilities)
        if (b.asset_type === 'native')
          spendable = reserve
            ? spendable -
              BigInt(reserve) *
                BigInt(
                  2 +
                    account.subentry_count +
                    account.num_sponsoring -
                    account.num_sponsored,
                )
            : 0n
        const available =
          spendable > 0n
            ? spendable / 10000000n +
              '.' +
              String(spendable % 10000000n).padStart(7, '0')
            : '0'
        if (b.asset_type === 'native') {
          const route = bestRoute.get('native')
          if (!route && spendable > 0n) {
            partialProbes.push({
              assetType: 'native',
              code: 'XLM',
              balance: b.balance,
              available,
              isNative: true,
            })
          } else {
            assets.push({
              code: 'XLM',
              balance: b.balance,
              available,
              direct: false,
              estimate: route?.source_amount,
              path: route?.path || [],
            })
          }
          continue
        }
        if (!b.asset_code || !b.asset_issuer || b.is_authorized === false)
          continue
        if (b.asset_code === 'USDC' && b.asset_issuer === net.usdcIssuer) {
          assets.push({
            code: 'USDC',
            issuer: b.asset_issuer,
            balance: b.balance,
            available,
            direct: true,
          })
          continue
        }
        const key = b.asset_code + ':' + b.asset_issuer
        const route = bestRoute.get(key)
        if (
          !['XLM', 'USDC', 'MULTI'].includes(b.asset_code) &&
          spendable > 0n
        ) {
          if (route) {
            assets.push({
              code: b.asset_code,
              issuer: b.asset_issuer,
              balance: b.balance,
              available,
              direct: false,
              estimate: route.source_amount,
              path: route.path || [],
            })
          } else {
            // Probe partial-balance liquidity via strict-send so tokens that
            // cover part of the share can still participate in Combine assets.
            partialProbes.push({
              assetType: b.asset_type,
              code: b.asset_code,
              issuer: b.asset_issuer,
              balance: b.balance,
              available,
              isNative: false,
            })
          }
        }
      }

      if (partialProbes.length) {
        // Two account-wide probes find partial routes even when sending the
        // entire balance would exhaust the book. Never infer a maximum from
        // these samples. The planner always requotes the requested amount.
        const partial = new Set<string>()
        const probes = new Set([units(amount) / 10n, units(amount) / 1000n])
        probes.delete(0n)
        await Promise.all(
          [...probes].map(async (size) => {
            const value =
              size / 10000000n + '.' + String(size % 10000000n).padStart(7, '0')
            try {
              const res = await receive(value)
              if (!res.ok) return
              const data = await res.json()
              for (const r of data._embedded?.records || []) {
                if (validRoute(r) && units(r.destination_amount) === size)
                  partial.add(
                    r.source_asset_type === 'native'
                      ? 'native'
                      : r.source_asset_code + ':' + r.source_asset_issuer,
                  )
              }
            } catch {
              /* Strict-send fallback below. */
            }
          }),
        )
        const missing = partialProbes.filter((p) => {
          if (!partial.has(p.isNative ? 'native' : p.code + ':' + p.issuer))
            return true
          assets.push({
            code: p.code,
            issuer: p.issuer,
            balance: p.balance,
            available: p.available,
            direct: false,
          })
          return false
        })
        const probed = await Promise.all(
          missing.slice(0, 8).map(async (p) => {
            try {
              const q = new URLSearchParams({
                source_asset_type: p.assetType,
                source_amount: p.available,
                destination_assets: 'USDC:' + net.usdcIssuer,
                ...(p.isNative
                  ? {}
                  : {
                      source_asset_code: p.code,
                      source_asset_issuer: p.issuer || '',
                    }),
              })
              const res = await fetch(
                net.horizonUrl + '/paths/strict-send?' + q,
                {
                  cache: 'no-store',
                  redirect: 'manual',
                  signal: AbortSignal.timeout(8000),
                },
              )
              if (!res.ok)
                return p.isNative
                  ? { ...p, maxUsdc: undefined, path: [] }
                  : null
              const data = (await res.json()) as {
                _embedded?: { records?: HorizonPath[] }
              }
              let best: HorizonPath | undefined
              for (const r of data._embedded?.records || []) {
                if (
                  validRoute(r) &&
                  (p.isNative
                    ? r.source_asset_type === 'native'
                    : r.source_asset_code === p.code &&
                      r.source_asset_issuer === p.issuer) &&
                  units(r.source_amount) === units(p.available) &&
                  units(r.destination_amount) > 0n &&
                  (!best ||
                    units(r.destination_amount) >
                      units(best.destination_amount))
                )
                  best = r
              }
              if (!best && !p.isNative) return null
              return {
                ...p,
                maxUsdc: best?.destination_amount,
                path: best?.path || [],
              }
            } catch {
              return p.isNative ? { ...p, maxUsdc: undefined, path: [] } : null
            }
          }),
        )
        for (const item of probed) {
          if (!item) continue
          assets.push({
            code: item.code,
            ...(item.issuer ? { issuer: item.issuer } : {}),
            balance: item.balance,
            available: item.available,
            direct: false,
            ...(item.maxUsdc ? { maxUsdc: item.maxUsdc } : {}),
            path: item.path,
          })
        }
      }

      // Sort: USDC first, XLM second, then other tokens alphabetically.
      assets.sort((a, b) => {
        const rank = (x: string) => (x === 'USDC' ? 0 : x === 'XLM' ? 1 : 2)
        return rank(a.code) - rank(b.code) || a.code.localeCompare(b.code)
      })

      return Response.json({ assets, refundReadiness }, { headers })
    } catch {
      return Response.json({ assets: [] }, { headers })
    }
  })
}
