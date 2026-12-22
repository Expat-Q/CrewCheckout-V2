import test from 'node:test'
import assert from 'node:assert/strict'
import { checkConsent, rememberConsent } from '../app/consent.ts'
test('Tab consent survives reload, blocks changed terms, clears on withdrawal and requires review on a new device', async (t) => {
  const data = new Map()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    },
  })
  globalThis.window = { confirm: () => false }
  t.after(() => {
    delete globalThis.window
    delete globalThis.sessionStorage
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
  })
  const v = {
    id: 'example',
    attempt: 1,
    reference: 'A44',
    expires: 2100000000,
    merchant: 'seller',
    policy: 'Refunds',
    me: 1,
    total: '10',
    shares: [
      { amount: '4' },
      { address: 'buyer', asset: 'XLM', amount: '6', cap: '5' },
    ],
  }
  await rememberConsent(v, 'buyer', false)
  assert.equal(data.size, 1)
  assert.ok(!JSON.stringify([...data]).includes('buyer'))
  await checkConsent(structuredClone(v), 'buyer')
  for (const change of [
    { merchant: 'other' },
    { policy: 'changed' },
    { shares: [v.shares[0], { ...v.shares[1], cap: '8' }] },
  ]) {
    await assert.rejects(checkConsent({ ...v, ...change }, 'buyer'), /differ/)
  }
  await rememberConsent(v, 'buyer', true)
  assert.equal(data.size, 0)
  await assert.rejects(checkConsent(v, 'buyer'), /cancelled/)
  globalThis.window.confirm = () => true
  await checkConsent(v, 'buyer')
})
