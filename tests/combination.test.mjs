import test from 'node:test'
import assert from 'node:assert/strict'
import { planCombination, QuoteUnavailable } from '../app/combination.ts'
import {
  refundUnits as units,
  formatRefund as decimal,
} from '../prototype/refund-plan.mjs'
import { GET as holdings } from '../app/api/wallet-assets/route.ts'
import { getNetwork, runWithNetwork } from '../service/network.mjs'
const plan = (
  amount,
  balances,
  quote = async (_, value) => ({ amount: value }),
  fee = 0n,
) =>
  planCombination(
    units(amount),
    Object.entries(balances).map(([code, available]) => ({ code, available })),
    fee,
    quote,
    units,
    decimal,
  )
test('Spendable balances constrain every leg regardless of wallet order', async () => {
  const three = await plan('100', { USDC: '40', XLM: '55', EURC: '5' })
  assert.deepEqual(
    three.map((l) => units(l.amount)),
    [40n, 55n, 5n].map((n) => n * 10000000n),
  )
  const two = await plan('5', { USDC: '2', XLM: '10' }, async (_, value) => ({
    amount: decimal(units(value) * 2n),
  }))
  assert.equal(units(two[1].cap), 60000000n)
  await assert.rejects(
    plan('5', { USDC: '2', XLM: '3' }, undefined, 1n),
    /cannot cover/,
  )
  await assert.rejects(plan('0.0000001', { USDC: '2', XLM: '3' }), /too small/)
})
test('No silent cap increases after quoting individual assets', async () => {
  await assert.rejects(
    plan('5', { XLM: '3', EURC: '3' }, async (_, amount) => ({
      amount: units(amount) === 50000000n ? '5' : '4',
    })),
    /cannot cover/,
  )
})
test('Reject explicit public network requests before calling a payment handler', () => {
  for (const request of [
    new Request('https://test.invalid/api/crew?network=mainnet'),
    new Request('https://test.invalid/api/crew', {
      headers: { 'x-crew-network': 'mainnet' },
    }),
  ]) {
    assert.equal(
      runWithNetwork(request, () => assert.fail('unexpected payment handler'))
        .status,
      403,
    )
  }
})
test('Shallow order book and partial-balance 3-asset combination succeed with slippage buffer', async () => {
  // Neither XLM nor EURC can cover the full 60 USDC remainder alone,
  // but together (35 + 25) + 40 USDC they cover 100 USDC cleanly.
  const holdings = [
    { code: 'USDC', available: '40' },
    { code: 'XLM', available: '100', maxUsdc: '35' },
    {
      code: 'EURC',
      available: '70',
      maxUsdc: '30',
      issuer: 'G'.padEnd(56, 'A'),
    },
  ]
  const quote = async (asset, part) => {
    const u = units(part)
    if (asset.code === 'XLM' && u > units('35'))
      throw Error('No depth for full remainder')
    if (asset.code === 'EURC' && u > units('30'))
      throw Error('No depth for full remainder')
    return { amount: decimal(u * 2n) }
  }
  const legs = await planCombination(
    units('100'),
    holdings,
    0n,
    quote,
    units,
    decimal,
    200, // +2% slippage buffer
  )
  assert.equal(legs.length, 3)
  assert.equal(
    legs.reduce((s, l) => s + units(l.amount), 0n),
    units('100'),
  )
  // Caps include +2% buffer without exceeding available spendable balance
  for (const leg of legs) {
    if (leg.asset === 'USDC') continue
    const h = holdings.find((x) => x.code === leg.asset)
    assert.ok(units(leg.cap) <= units(h.available))
    assert.ok(units(leg.cap) > units(leg.amount) * 2n)
  }
})

test('Uneven liquidity redistributes the USDC remainder in either direction', async () => {
  for (const [x, y] of [
    [20, 40],
    [35, 25],
    [30, 30],
    [50, 10],
    [15, 45],
  ]) {
    let n = 0
    const legs = await plan(
      '100',
      { USDC: '40', XLM: '100', EURC: '100' },
      async ({ code }, amount) => {
        n++
        if (units(amount) > units(String(code === 'XLM' ? x : y)))
          throw Error('insufficient depth')
        return { amount }
      },
    )
    assert.deepEqual(
      legs.map((l) => Number(l.amount)),
      [40, x, y],
    )
    assert.ok(n <= 20)
  }
})

test('Provider errors stop the search, and no route is distinct from low balances', async () => {
  let n = 0
  await assert.rejects(
    plan('100', { USDC: '40', XLM: '100' }, async () => {
      n++
      throw new QuoteUnavailable('unavailable')
    }),
    /unavailable/,
  )
  assert.equal(n, 1)
  await assert.rejects(
    plan('100', { USDC: '40', XLM: '100' }, async () => {
      throw Error('no quote')
    }),
    /No route/,
  )
})

test('Discovery filters unsupported XLM paths, matches issuers, finds a shallow route and checks refund readiness', async (t) => {
  const { usdcIssuer, eurcIssuer } = getNetwork()
  const request = new Request(
    'https://test.invalid/api/wallet-assets?amount=100&address=' + usdcIssuer,
  )
  const credit = {
    asset_type: 'credit_alphanum4',
    asset_code: 'USDC',
    asset_issuer: usdcIssuer,
    is_authorized: true,
    balance: '40',
    buying_liabilities: '10',
    limit: '150',
  }
  const account = {
    data: {},
    subentry_count: 3,
    num_sponsoring: 0,
    num_sponsored: 0,
    balances: [
      { asset_type: 'native', balance: '150' },
      credit,
      {
        ...credit,
        asset_code: 'EURC',
        asset_issuer: eurcIssuer,
        balance: '200',
      },
      {
        ...credit,
        asset_code: 'EURC',
        asset_issuer: usdcIssuer,
        balance: '200',
      },
    ],
  }
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(url)
    if (u.pathname.startsWith('/accounts/')) return Response.json(account)
    const destination_amount = u.searchParams.get('destination_amount')
    const route = {
      source_amount: '10',
      destination_amount,
      destination_asset_code: 'USDC',
      destination_asset_issuer: usdcIssuer,
    }
    const records =
      u.pathname === '/ledgers'
        ? [{ base_reserve_in_stroops: 5000000 }]
        : u.pathname === '/paths/strict-receive'
          ? [
              {
                ...route,
                source_asset_type: 'native',
                path: [{ asset_type: 'credit_alphanum4' }],
              },
              ...(Number(destination_amount) <= 10
                ? [
                    {
                      ...route,
                      source_asset_type: 'credit_alphanum4',
                      source_asset_code: 'EURC',
                      source_asset_issuer: eurcIssuer,
                      path: [],
                    },
                  ]
                : []),
            ]
          : []
    return Response.json({ _embedded: { records } })
  })
  const read = async () => (await holdings(request)).json()
  const original = await read()
  assert.equal(original.refundReadiness, 'ready')
  assert.deepEqual(
    original.assets.filter((a) => a.code === 'EURC').map((a) => a.issuer),
    [eurcIssuer],
  )
  assert.ok(original.assets.every((a) => !a.estimate))
  credit.limit = '149'
  assert.equal((await read()).refundReadiness, 'limit')
  credit.is_authorized = false
  assert.equal((await read()).refundReadiness, 'trustline')
  account.data['config.memo_required'] = 'MQ=='
  assert.equal((await read()).refundReadiness, 'memo')
})
