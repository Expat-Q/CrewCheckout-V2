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
    { kind: 'personal', creator: 'other' },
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

test('Changing a component of an approved asset combination invalidates consent', async (t) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const saved = new Map()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: (k) => saved.get(k), setItem: (k, v) => saved.set(k, v) },
  })
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'sessionStorage', before)
    else delete globalThis.sessionStorage
  })
  const v = {
    id: 'multi',
    attempt: 1,
    me: 0,
    shares: [
      {
        address: 'alice',
        asset: 'MULTI',
        amount: '10',
        legs: [
          { asset: 'USDC', amount: '4' },
          { asset: 'EURC', amount: '6', cap: '8', assetIssuer: 'issuer' },
        ],
      },
    ],
  }
  await rememberConsent(v, 'alice', false)
  await checkConsent(v, 'alice')
  for (const edit of [
    { cap: '9' },
    { assetIssuer: 'other' },
    { path: [{ asset_type: 'native' }] },
  ]) {
    const changed = structuredClone(v)
    Object.assign(changed.shares[0].legs[1], edit)
    await assert.rejects(checkConsent(changed, 'alice'), /differ/)
  }
})
