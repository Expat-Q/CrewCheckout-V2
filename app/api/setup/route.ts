import { canUsePayments, unavailable } from '../../../service/deployment.mjs'
import { getNetwork, runWithNetwork } from '../../../service/network.mjs'
// Single-operation wallet setup helper. Never accept a payment envelope.
// Friendbot funding is strictly disabled on Stellar Mainnet.
import {
  Asset,
  Account,
  Operation,
  TransactionBuilder,
  Keypair,
  StrKey,
  Transaction,
} from '@stellar/stellar-sdk/base'
import { checkSignerAccount } from '../../../prototype/signatures.mjs'
export const runtime = 'nodejs'
const now = () => Math.floor(Date.now() / 1000)
const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const fail = (error: string, status = 422) => reply({ error }, status)
async function account(origin: string, address: string) {
  const res = await fetch(origin + '/accounts/' + address, {
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (res.status === 404) return null
  if (!res.ok) throw Error()
  const info = await res.json()
  if (info.account_id !== address) throw Error()
  return info
}
let minute = 0,
  used = 0
export async function POST(req: Request) {
  if (!canUsePayments()) return unavailable()
  return runWithNetwork(req, async () => {
  const network = getNetwork()
  const origin = network.horizonUrl
  const token = new Asset('USDC', network.usdcIssuer)
  const host = req.headers.get('host'),
    src = req.headers.get('origin')
  if (
    !host ||
    !src ||
    !['http://' + host, 'https://' + host].includes(src) ||
    !['same-origin', null].includes(req.headers.get('sec-fetch-site'))
  )
    return fail('Open the original checkout.', 403)
  if (req.headers.get('content-type') !== 'application/json')
    return fail('Use JSON.', 415)
  if (minute !== Math.floor(now() / 60)) {
    minute = Math.floor(now() / 60)
    used = 0
  }
  if (++used > 60)
    return fail('Too many wallet checks. Try again in one minute.', 429)
  let data
  try {
    const reader = req.body?.getReader()
    if (!reader) throw Error()
    let raw = '',
      size = 0
    const decode = new TextDecoder()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if ((size += value.length) > 2048) {
        await reader.cancel()
        throw Error()
      }
      raw += decode.decode(value, { stream: true })
    }
    data = JSON.parse(raw + decode.decode())
    if (
      typeof data.address !== 'string' ||
      !StrKey.isValidEd25519PublicKey(data.address) ||
      data.address === token.issuer ||
      !['fund', 'prepare', 'submit'].includes(data.action)
    )
      throw Error()
  } catch {
    return fail('Use your connected Testnet wallet.', 400)
  }
  const { address, action, signed } = data
  let info
  try {
    info = await account(origin, address)
  } catch {
    return fail('Unable to read ' + network.label + '. Try again shortly.', 503)
  }
  if (action === 'fund') {
    if (!network.allowFriendbot)
      return fail('Testnet faucet is disabled on Stellar Mainnet.', 404)
    if (info) return reply({ ok: true })
    try {
      const res = await fetch(
        'https://friendbot.stellar.org/?addr=' + address,
        {
          redirect: 'manual',
          cache: 'no-store',
          signal: AbortSignal.timeout(30000),
        },
      )
      if (res.ok && (await account(origin, address))) return reply({ ok: true })
    } catch {}
    return fail(
      'Funding not confirmed. Recheck funds before trying again. If needed, use Stellar Lab under wallet setup.',
      503,
    )
  }
  if (!info)
    return fail(
      network.allowFriendbot
        ? 'Activate this wallet with free test XLM first.'
        : 'Activate this Mainnet wallet with at least 1.5 XLM before enabling USDC.',
    )
  try {
    checkSignerAccount(address, info)
  } catch {
    return fail('Connect a single-signer Testnet wallet.')
  }
  const line = info.balances.find(
    (b: { asset_code: string; asset_issuer: string }) =>
      b.asset_code === token.code && b.asset_issuer === token.issuer,
  )
  if (line)
    return line.is_authorized
      ? reply({ ok: true })
      : fail(
          'The existing trustline is restricted by its issuer. Use another Testnet account.',
        )
  if (action === 'prepare')
    return reply({ sequence: info.sequence, expires: now() + 180 })
  let hash
  try {
    if (typeof signed !== 'string') throw Error()
    const tx = TransactionBuilder.fromXDR(signed, network.passphrase)
    if (!(tx instanceof Transaction)) throw Error()
    const expiry = Number(tx.timeBounds?.maxTime)
    if (
      !Number.isSafeInteger(expiry) ||
      expiry <= now() ||
      expiry > now() + 180
    )
      throw Error()
    const expected = new TransactionBuilder(
      new Account(address, info.sequence),
      {
        networkPassphrase: network.passphrase,
        fee: '100',
        timebounds: { minTime: 0, maxTime: expiry },
      },
    )
      .addOperation(Operation.changeTrust({ asset: token }))
      .build()
    const expectedHash = expected.hash()
    if (
      tx.signatures.length !== 1 ||
      tx.hash().some((b, i) => expectedHash[i] !== b) ||
      !Keypair.fromPublicKey(address).verify(
        tx.hash(),
        tx.signatures[0].signature.value,
      )
    )
      throw Error()
    hash = Array.from(tx.hash(), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    )
  } catch {
    return fail(
      'Wallet, sequence or approval changed. Recheck funds before retrying.',
      409,
    )
  }
  try {
    const res = await fetch(origin + '/transactions', {
      method: 'POST',
      body: new URLSearchParams({ tx: signed }),
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(22000),
    })
    const result = await res.json()
    if (res.ok && result.successful && result.hash === hash)
      return reply({ ok: true, hash })
    if (result.extras?.result_codes?.operations?.includes('op_low_reserve'))
      return fail(
        'You need additional test XLM for the reserve. Use Stellar Lab under wallet setup.',
      )
  } catch {}
  return fail(
    'Confirmation is delayed. Recheck funds before approving again.',
    503,
  )
  })
}
