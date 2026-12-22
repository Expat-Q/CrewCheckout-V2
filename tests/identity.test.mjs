import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@stellar/stellar-sdk'
import { challenge, verify } from '../service/identity.mjs'

const origin = 'http://localhost:3000'
const key = Keypair.random(),
  address = key.publicKey()
const request = {
  action: 'join',
  token: 'private-token',
  id: 'opaque-order-id',
  address,
  merchant: Keypair.random().publicKey(),
  asset: 'XLM',
  amount: '6',
  cap: '12.5',
  feePayer: true,
  feeStroops: 200,
}
const signed = (message, k = key) =>
  Buffer.from(k.signMessage(message)).toString('base64')
function proof(intent = request) {
  const { nonce, message } = challenge(intent, address, origin)
  return { nonce, signer: address, signature: signed(message) }
}

test('Ownership message binds the role action, origin, network, digest and signer without private URLs', () => {
  const { nonce, message } = challenge(request, address, origin)
  assert(!message.includes(request.token))
  assert(!message.includes(request.id))
  for (const text of [
    nonce,
    address,
    origin,
    'Test SDF Network',
    'Join a group payment',
    'Maximum spend 12.5 XLM',
    '200 stroops',
  ])
    assert(message.includes(text))
  const p = { signer: address, nonce, signature: signed(message) }
  const reorder = Object.fromEntries(Object.entries(request).reverse())
  assert.equal(verify(reorder, p, origin, address), address)
  assert.throws(() => verify(request, p, origin, address), /already used/)
})
test('Tampered actions, terms, payer credentials and other browser origins never verify', () => {
  for (const patch of [
    { action: 'deliver' },
    { token: 'other' },
    { cap: '13' },
    { feePayer: false },
    { extra: 'field' },
  ]) {
    assert.throws(
      () => verify({ ...request, ...patch }, proof(), origin, address),
      /did not match/,
    )
  }
  assert.throws(
    () => verify(request, proof(), 'https://localhost:3000', address),
    /did not match/,
  )
  assert.throws(
    () => verify(request, proof(), origin, Keypair.random().publicKey()),
    /did not match/,
  )
  assert.throws(
    () => verify(request, { ...proof(), signature: 'broken' }, origin, address),
    /did not match/,
  )
  const { nonce, message } = challenge(request, address, origin)
  assert.throws(
    () =>
      verify(
        request,
        {
          signer: address,
          nonce,
          signature: signed(message, Keypair.random()),
        },
        origin,
        address,
      ),
    /did not match/,
  )
  assert.throws(
    () =>
      verify(
        request,
        { signer: address, nonce, signature: signed(message) },
        origin,
        address,
      ),
    /already used/,
  )
})
test('Only supported intents can be approved. Challenges expire even if unused', (t) => {
  const stamp = Date.now()
  t.mock.method(Date, 'now', () => stamp)
  const p = proof()
  Date.now.mock.mockImplementation(() => stamp + 120000)
  assert.throws(() => verify(request, p, origin, address), /expired/)
  for (const action of ['bad', 'sign', 'toString', '__proto__'])
    assert.throws(() => challenge({ action }, address, origin))
  assert.throws(() => challenge(request, address, null))
  assert.throws(() =>
    challenge({ ...request, reference: 'test\ntext' }, address, origin),
  )
})
test('Merchant proof is action-specific and tied to the full invoice and attempt', () => {
  const base = {
    merchant: address,
    reference: 'CL-4',
    attempt: 1,
    seller: 'Court',
    title: 'Pair pass',
    total: '10',
    minutes: 30,
  }
  for (const action of [
    'issue',
    'recover',
    'unlock',
    'history',
    'deliver',
    'cancel',
    'retry',
  ]) {
    const intent = { action, ...base }
    assert.throws(() =>
      verify({ ...intent, attempt: 2 }, proof(intent), origin, address),
    )
    assert.equal(verify(intent, proof(intent), origin, address), address)
  }
})
