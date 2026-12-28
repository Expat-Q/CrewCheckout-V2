import assert from 'node:assert/strict'
import test from 'node:test'
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { getNetwork, resolveRequestNetwork } from '../service/network.mjs'
import { combine, verifyReply } from '../prototype/signatures.mjs'
import {
  canUseMainnet,
  canUsePayments,
  canUseTestnet,
} from '../service/deployment.mjs'
import { build, preflight } from '../service/stellar.mjs'

test('Network config defaults to Stellar Testnet Sandbox with Friendbot enabled', () => {
  const net = getNetwork({})
  assert.equal(net.id, 'testnet')
  assert.equal(net.isMainnet, false)
  assert.equal(net.allowFriendbot, true)
  assert.equal(net.passphrase, 'Test SDF Network ; September 2015')
  assert.equal(
    net.usdcIssuer,
    'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  )
  assert.equal(net.horizonUrl, 'https://horizon-testnet.stellar.org')
})

test('Mainnet config uses Circle Mainnet USDC, disables Friendbot, and stays locked unless CREW_MAINNET_LIVE=1', () => {
  const locked = getNetwork({ CREW_ENVIRONMENT: 'mainnet' })
  assert.equal(locked.id, 'mainnet')
  assert.equal(locked.isMainnet, true)
  assert.equal(locked.live, false)
  assert.equal(locked.allowFriendbot, false)
  assert.equal(locked.passphrase, 'Public Global Stellar Network ; September 2015')
  assert.equal(
    locked.usdcIssuer,
    'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
  )
  assert.equal(locked.horizonUrl, 'https://horizon.stellar.org')
  assert.equal(canUseTestnet({ CREW_ENVIRONMENT: 'mainnet' }), false)
  assert.equal(canUseMainnet({ CREW_ENVIRONMENT: 'mainnet' }), false)
  assert.equal(canUsePayments({ CREW_ENVIRONMENT: 'mainnet' }), false)

  const liveEnv = {
    CREW_ENVIRONMENT: 'mainnet',
    CREW_MAINNET_LIVE: '1',
    STELLAR_HORIZON_URL: 'https://stellar-mainnet.example.com/',
  }
  const live = getNetwork(liveEnv)
  assert.equal(live.live, true)
  assert.equal(live.allowFriendbot, false)
  assert.equal(live.horizonUrl, 'https://stellar-mainnet.example.com')
  assert.equal(canUseMainnet(liveEnv), true)
  assert.equal(canUsePayments(liveEnv), true)

  const dualVercel = {
    VERCEL: '1',
    CREW_ENVIRONMENT: 'dual',
    CREW_MAINNET_LIVE: '1',
  }
  assert.equal(canUseTestnet(dualVercel), true)
  assert.equal(canUseMainnet(dualVercel), true)
  assert.equal(
    resolveRequestNetwork(
      { url: 'https://crew-checkout.vercel.app/api/orders', headers: new Headers({ 'x-crew-network': 'mainnet' }) },
      dualVercel,
    ),
    'mainnet',
  )
  assert.equal(
    resolveRequestNetwork(
      { url: 'https://crew-checkout.vercel.app/api/orders', headers: new Headers() },
      dualVercel,
    ),
    'testnet',
  )
  assert.equal(
    canUseMainnet({ VERCEL: '1', CREW_ENVIRONMENT: 'dual' }),
    false,
  )
})

test('Mainnet build and preflight propagate dynamic surge fee_stats end-to-end', async () => {
  const prevEnv = {
    CREW_ENVIRONMENT: process.env.CREW_ENVIRONMENT,
    CREW_MAINNET_LIVE: process.env.CREW_MAINNET_LIVE,
  }
  const prevFetch = globalThis.fetch
  const merchant = Keypair.random().publicKey()
  const payerKey = Keypair.random()
  const payer = payerKey.publicKey()
  const mainnetUsdc =
    'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'

  process.env.CREW_ENVIRONMENT = 'mainnet'
  process.env.CREW_MAINNET_LIVE = '1'
  globalThis.fetch = async (url) => {
    const path = String(url)
    if (path.endsWith('/fee_stats'))
      return Response.json({ fee_charged: { p95: '500' } })
    if (path.includes('/ledgers'))
      return Response.json({
        _embedded: {
          records: [
            { base_reserve_in_stroops: '5000000', base_fee_in_stroops: '200' },
          ],
        },
      })
    if (path.includes('/accounts/' + merchant))
      return Response.json({
        account_id: merchant,
        sequence: '10',
        subentry_count: 1,
        num_sponsoring: 0,
        num_sponsored: 0,
        signers: [{ key: merchant, weight: 1, type: 'ed25519_public_key' }],
        thresholds: { low_threshold: 0, med_threshold: 1, high_threshold: 1 },
        balances: [
          { asset_type: 'native', balance: '100.0000000', selling_liabilities: '0.0000000' },
          {
            asset_code: 'USDC',
            asset_issuer: mainnetUsdc,
            balance: '0.0000000',
            limit: '1000.0000000',
            buying_liabilities: '0.0000000',
            selling_liabilities: '0.0000000',
            is_authorized: true,
          },
        ],
      })
    if (path.includes('/accounts/' + payer))
      return Response.json({
        account_id: payer,
        sequence: '42',
        subentry_count: 1,
        num_sponsoring: 0,
        num_sponsored: 0,
        signers: [{ key: payer, weight: 1, type: 'ed25519_public_key' }],
        thresholds: { low_threshold: 0, med_threshold: 1, high_threshold: 1 },
        balances: [
          { asset_type: 'native', balance: '100.0000000', selling_liabilities: '0.0000000' },
          {
            asset_code: 'USDC',
            asset_issuer: mainnetUsdc,
            balance: '50.0000000',
            limit: '1000.0000000',
            buying_liabilities: '0.0000000',
            selling_liabilities: '0.0000000',
            is_authorized: true,
          },
        ],
      })
    throw new Error('Unexpected fetch: ' + path)
  }

  try {
    const view = {
      merchant,
      total: '10',
      expires: Math.floor(Date.now() / 1000) + 600,
      shares: [{ address: payer, amount: '10', asset: 'USDC' }],
    }
    const built = await build(view)
    assert.equal(built.fee, '500')
    const tx = TransactionBuilder.fromXDR(built.unsigned, Networks.PUBLIC)
    assert.equal(tx.fee, '500')

    // Sign with Mainnet passphrase and verify verifyReply + combine succeed on PUBLIC
    tx.sign(payerKey)
    const signedXdr = tx.toXDR()
    assert.equal(
      verifyReply(built.unsigned, built.hash, payer, signedXdr, Networks.PUBLIC),
      true,
    )
    const combined = combine(
      built.unsigned,
      built.hash,
      { [payer]: signedXdr },
      Networks.PUBLIC,
    )
    const parsedCombined = TransactionBuilder.fromXDR(combined, Networks.PUBLIC)
    assert.equal(parsedCombined.signatures.length, 1)

    await preflight({ ...view, ...built })
  } finally {
    globalThis.fetch = prevFetch
    if (prevEnv.CREW_ENVIRONMENT === undefined) delete process.env.CREW_ENVIRONMENT
    else process.env.CREW_ENVIRONMENT = prevEnv.CREW_ENVIRONMENT
    if (prevEnv.CREW_MAINNET_LIVE === undefined) delete process.env.CREW_MAINNET_LIVE
    else process.env.CREW_MAINNET_LIVE = prevEnv.CREW_MAINNET_LIVE
  }
})
