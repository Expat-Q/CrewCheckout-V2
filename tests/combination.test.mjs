import test from 'node:test'
import assert from 'node:assert/strict'
import { planCombination } from '../app/combination.ts'
import {
  refundUnits as units,
  formatRefund as decimal,
} from '../prototype/refund-plan.mjs'
import { runWithNetwork } from '../service/network.mjs'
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
    { code: 'EURC', available: '70', maxUsdc: '30', issuer: 'G'.padEnd(56, 'A') },
  ]
  const quote = async (asset, part) => {
    const u = units(part)
    if (asset.code === 'XLM' && u > units('35')) throw Error('No depth for full remainder')
    if (asset.code === 'EURC' && u > units('30')) throw Error('No depth for full remainder')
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
