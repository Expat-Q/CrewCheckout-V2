import {
  Asset,
  StrKey,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk/base'
import { canUsePayments, unavailable } from '../../../service/deployment.mjs'
import { getNetwork, runWithNetwork } from '../../../service/network.mjs'
import { recommendedFee } from '../../../service/stellar.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: Request) {
  if (!canUsePayments()) return unavailable()
  return runWithNetwork(req, async () => {
    const host = req.headers.get('host')
    const origin = req.headers.get('origin')
    const site = req.headers.get('sec-fetch-site')
    if (
      !host ||
      !origin ||
      !['http://' + host, 'https://' + host].includes(origin) ||
      (site && site !== 'same-origin' && site !== 'none')
    )
      return reply({ error: 'Open CrewCheckout directly.' }, 403)
    if (
      req.headers.get('content-type')?.split(';')[0].trim() !==
      'application/json'
    )
      return reply({ error: 'Use JSON.' }, 415)

    let data
    try {
      data = await req.json()
    } catch {
      return reply({ error: 'Invalid request.' }, 400)
    }

    const net = getNetwork()
    const address = data?.address
    if (typeof address !== 'string' || !StrKey.isValidEd25519PublicKey(address))
      return reply({ error: 'Valid Stellar address required.' }, 400)

    if (data.action === 'prepare') {
      try {
        const [accRes, ledRes, payRes, fee] = await Promise.all([
          fetch(net.horizonUrl + '/accounts/' + address, {
            cache: 'no-store',
            redirect: 'manual',
            signal: AbortSignal.timeout(10000),
          }),
          fetch(net.horizonUrl + '/ledgers?limit=1&order=desc', {
            cache: 'no-store',
            redirect: 'manual',
            signal: AbortSignal.timeout(10000),
          }),
          fetch(
            net.horizonUrl +
              '/accounts/' +
              address +
              '/payments?limit=8&order=desc',
            {
              cache: 'no-store',
              redirect: 'manual',
              signal: AbortSignal.timeout(10000),
            },
          ).catch(() => null),
          recommendedFee(),
        ])
        if (accRes.status === 404)
          return reply({
            activated: false,
            usdc: '0',
            xlm: '0',
            balances: [],
            recent: [],
            reserveXlm: '1.5',
            fee,
          })
        if (!accRes.ok || !ledRes.ok)
          return reply({ error: 'Unable to reach ' + net.label + '.' }, 503)

        const acc = await accRes.json()
        const ledData = await ledRes.json()
        const ledger = ledData?._embedded?.records?.[0]
        const baseReserve = BigInt(ledger?.base_reserve_in_stroops || 5000000)
        const reserveStroops =
          baseReserve *
          BigInt(
            2 +
              (acc.subentry_count || 0) +
              (acc.num_sponsoring || 0) -
              (acc.num_sponsored || 0),
          )
        const native = acc.balances?.find(
          (b: { asset_type: string }) => b.asset_type === 'native',
        )
        const usdc = acc.balances?.find(
          (b: { asset_code?: string; asset_issuer?: string }) =>
            b.asset_code === 'USDC' && b.asset_issuer === net.usdcIssuer,
        )
        const balances = (acc.balances || [])
          .filter(
            (b: { asset_type: string }) =>
              b.asset_type !== 'liquidity_pool_shares',
          )
          .map(
            (b: {
              asset_type: string
              asset_code?: string
              asset_issuer?: string
              balance: string
            }) => ({
              code: b.asset_type === 'native' ? 'XLM' : b.asset_code || '',
              issuer: b.asset_issuer,
              balance: b.balance,
            }),
          )
        const payJson = payRes?.ok ? await payRes.json().catch(() => null) : null
        const recent = (payJson?._embedded?.records || []).map(
          (p: {
            id: string
            type: string
            from?: string
            to?: string
            amount?: string
            starting_balance?: string
            asset_type?: string
            asset_code?: string
            created_at: string
            transaction_hash: string
          }) => ({
            id: p.id,
            type: p.type,
            direction: p.to === address ? 'in' : 'out',
            counterparty: p.to === address ? p.from : p.to,
            amount: p.amount || p.starting_balance || '0',
            asset:
              p.asset_type === 'native' || p.type === 'create_account'
                ? 'XLM'
                : p.asset_code || 'XLM',
            createdAt: p.created_at,
            hash: p.transaction_hash,
          }),
        )
        return reply({
          activated: true,
          sequence: acc.sequence,
          usdc: usdc?.balance || '0',
          usdcAuthorized: usdc?.is_authorized === true,
          xlm: native?.balance || '0',
          balances,
          recent,
          reserveXlm: (Number(reserveStroops) / 1e7).toFixed(7),
          fee,
        })
      } catch {
        return reply({ error: 'Could not load wallet balances.' }, 503)
      }
    }

    if (data.action === 'submit') {
      const signed = data?.signed
      if (typeof signed !== 'string' || signed.length > 4096)
        return reply({ error: 'Invalid signed transaction.' }, 400)
      try {
        const tx = TransactionBuilder.fromXDR(signed, net.passphrase)
        if (
          !(tx instanceof Transaction) ||
          tx.source !== address ||
          tx.operations.length !== 1 ||
          tx.operations[0].type !== 'payment'
        )
          return reply(
            { error: 'Withdrawals must be a single payment transaction.' },
            400,
          )
        const res = await fetch(net.horizonUrl + '/transactions', {
          method: 'POST',
          body: new URLSearchParams({ tx: signed }),
          cache: 'no-store',
          redirect: 'manual',
          signal: AbortSignal.timeout(22000),
        })
        const result = await res.json().catch(() => null)
        if (res.ok && result?.successful)
          return reply({ ok: true, hash: result.hash })
        return reply(
          {
            error:
              result?.extras?.result_codes?.operations?.[0] ||
              'Withdrawal failed on ' + net.label + '.',
          },
          422,
        )
      } catch {
        return reply({ error: 'Could not submit withdrawal.' }, 503)
      }
    }

    return reply({ error: 'Unsupported action.' }, 400)
  })
}
