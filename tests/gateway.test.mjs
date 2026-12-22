import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@stellar/stellar-sdk'
import { createGateway } from '../service/gateway.mjs'
import { createStore } from '../service/store.mjs'
test('HTTP permissions separate seller sessions, leader links and payer ownership', async (t) => {
  const store = createStore(
    { async merchantCheck() {}, async payerCheck() {} },
    ':memory:',
  )
  t.after(() => store.close())
  const run = createGateway(store),
    origin = 'https://example.org'
  const seller = Keypair.random(),
    payer = Keypair.random(),
    merchant = seller.publicKey(),
    reference = 'PASS-01'
  async function prove(intent, k) {
    const signer = k.publicKey()
    const {
      body: { message, nonce },
    } = await run({ action: 'challenge', intent, signer }, origin)
    return run(
      {
        ...intent,
        proof: {
          nonce,
          signer,
          signature: Buffer.from(k.signMessage(message)).toString('base64'),
        },
      },
      origin,
    )
  }
  const order = {
    action: 'issue',
    merchant,
    reference,
    seller: 'Events',
    title: 'Two seats',
    total: '10',
    minutes: 15,
    requestId: 'a'.repeat(32),
  }
  await assert.rejects(run({ ...order, action: 'create' }, origin))
  await assert.rejects(run(order, origin))
  await assert.rejects(prove(order, payer))
  const {
    body: { id, admin },
    cookie,
  } = await prove(order, seller)
  assert.match(cookie, /HttpOnly; SameSite=Strict; Secure/)
  const read = { action: 'get', id, token: admin }
  await assert.rejects(run(read, origin))
  const {
    body: { leader },
  } = await run(read, origin, cookie)
  assert.ok(leader)
  const {
    body: { invites },
  } = await run(
    {
      action: 'allocate',
      id,
      token: leader,
      shares: [
        { name: 'Ada', amount: '4' },
        { name: 'Tobi', amount: '6' },
      ],
    },
    origin,
  )
  const join = {
    action: 'join',
    address: payer.publicKey(),
    id,
    token: invites[0],
    merchant,
    attempt: 1,
    reference,
    amount: '4',
    asset: 'USDC',
    cap: '4',
    feeStroops: 200,
    feePayer: true,
  }
  await assert.rejects(run(join, origin, cookie))
  await assert.rejects(prove({ ...join, amount: '5' }, payer), {
    httpStatus: 409,
  })
  assert.equal((await prove(join, payer)).body.me, 0)
  const leave = {
    action: 'leave',
    id,
    token: join.token,
    reference,
    attempt: 1,
    address: join.address,
  }
  await assert.rejects(run(leave, origin, cookie))
  await assert.rejects(prove(leave, seller))
  await assert.rejects(prove({ ...leave, address: merchant }, seller))
  const left = (await prove(leave, payer)).body.shares[0]
  assert.equal(left.joined, false)
  assert.equal(left.needsChange, true)
  assert.equal(left.expected, join.address)
  await run({ action: 'logout' }, origin, cookie)
  await assert.rejects(run(read, origin, cookie))
  const { cookie: fresh } = await prove({ action: 'history', merchant }, seller)
  assert.equal((await run(read, origin, fresh)).body.me, -1)
})
