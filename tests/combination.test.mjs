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
