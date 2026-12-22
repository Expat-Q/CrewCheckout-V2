import test from 'node:test'
import assert from 'node:assert/strict'
import { analyse } from '../service/pilot-study.mjs'
const current = {
  setupSeconds: 60,
  outcome: 'confirmed',
  confirmSeconds: 180,
  followUps: 2,
  supportSeconds: 5,
  reconciliationSeconds: 50,
  deliverySeconds: 10,
}
test('Merchant comparisons retain abandonment and pending denominators and compare only matched confirmations', () => {
  const report = analyse([
    { current, crew: { ...current, confirmSeconds: 160 } },
    {
      current,
      crew: {
        ...current,
        outcome: 'abandoned',
        cause: 'wallet',
        confirmSeconds: null,
      },
    },
    {
      current,
      crew: {
        ...current,
        outcome: 'pending',
        cause: 'network',
        confirmSeconds: null,
      },
    },
  ])
  assert.equal(report.matchedConfirmed, 1)
  assert.equal(report.medianSecondsSaved, 20)
  assert.equal(report.crew.attempts, 3)
  assert.equal(report.crew.pending, 1)
  assert.equal(report.crew.abandoned, 1)
  assert.equal(report.crew.unconfirmedCauses.wallet, 1)
})
test('Incomplete data cannot masquerade as a merchant result', () => {
  assert.throws(() => analyse([]))
  assert.throws(() => analyse([{ current }]))
  assert.throws(() =>
    analyse([{ current, crew: { ...current, followUps: -1 } }]),
  )
})
