import test from 'node:test'
import assert from 'node:assert/strict'
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk'
import { checkSignerAccount, review, verifyReply, combine, units } from '../prototype/signatures.mjs'

const [a, b, m, issuer, stranger] = Array.from({length: 5}, () => Keypair.random())
const [A, B, M, I, X] = [a, b, m, issuer, stranger].map(k => k.publicKey())
const maxTime = Math.floor(Date.now() / 1000) + 250
const asset = new Asset('CREWUSD', I)
const intent = {
  network: Networks.TESTNET, merchant: M, total: '10', asset: asset.toString(),
  sequence: '2', fee: '200', maxTime: String(maxTime),
  shares: [
    {address: A, sendAsset: asset.toString(), amount: '4', sendMax: '4'},
    {address: B, sendAsset: 'native', amount: '6', sendMax: '15'}
  ]
}
function build(options = {}) {
  const destination = options.merchant ?? M
  const destAsset = options.asset ?? asset
  const ops = [
    Operation.payment({source: A, destination, asset: destAsset, amount: options.amount ?? '4'}),
    Operation.pathPaymentStrictReceive({source: options.b ?? B, destination, destAsset,
      destAmount: '6', sendAsset: Asset.native(), sendMax: options.cap ?? '15', path: options.path ?? []})
  ]
  if (options.extra) ops.push(Operation.manageData({source: X, name: 'hidden', value: 'no'}))
  if (options.reverse) ops.reverse()
  const builder = new TransactionBuilder(new Account(options.source ?? A, options.seq ?? '1'), {
    fee: options.fee ?? '100', networkPassphrase: Networks.TESTNET,
    timebounds: {minTime: 0, maxTime: options.end ?? maxTime}
  })
  ops.forEach(op => builder.addOperation(op))
  return builder.build().toXDR()
}
const read = (xdr, network = Networks.TESTNET) => TransactionBuilder.fromXDR(xdr, network)
const unsigned = build()
const frozen = review(unsigned, intent)
function sign(key, body = unsigned, network = Networks.TESTNET) {
  const tx = read(body, network)
  tx.sign(key)
  return tx.toXDR()
}
const signed = { [B]: sign(b), [A]: sign(a) }
const merge = replies => combine(unsigned, frozen, replies)

test('two independent sign-only envelopes combine in op order with unchanged testnet hash', () => {
  assert.equal(verifyReply(unsigned, frozen, A, signed[A]), true)
  const tx = read(merge(signed))
  assert.equal(tx.signatures.length, 2)
  assert.equal(Buffer.from(tx.hash()).toString('hex'), frozen)
  assert.ok([a,b].every((k,i) => k.verify(tx.hash(), tx.signatures[i].signature.value)))
})
for (const [label, options] of Object.entries({
  destination: {merchant: X}, contribution: {amount: '4.0000001'}, issuer: {asset: new Asset('CREWUSD', X)},
  sendMax: {cap: '15.0000001'}, expiration: {end: maxTime - 1}, fee: {fee: '101'},
  order: {reverse: true}, sequence: {seq: '2'}, source: {source: B}, additionalOperation: {extra: true},
  route: {path: [new Asset('ALT', X)]}, duplicateParticipant: {b: A}
})) {
  test('D rejects changed ' + label + ' and verifies old signatures fail', () => {
    const changed = build(options)
    assert.throws(() => review(changed, intent))
    assert.throws(() => merge({...signed, [A]: sign(a, changed)}))
    for (const key of [a, b]) {
      const oldSig = read(signed[key.publicKey()]).signatures[0].signature.value
      assert.equal(key.verify(read(changed).hash(), oldSig), false)
    }
  })
}
test('reject expired and unbounded app windows', () => {
  for (const end of [1, 0, maxTime + 1000]) {
    assert.throws(() => review(build({end}), {...intent, maxTime: String(end)}), /window/)
  }
})
test('reject missing, duplicate, extra, substituted, malformed or wrong-network authorization', () => {
  const duplicate = read(signed[A])
  duplicate.signatures.push(duplicate.signatures[0])
  const forged = read(signed[A])
  forged.signatures[0].signature.value[0] ^= 1
  for (const replies of [
    {[A]: signed[A]}, {...signed, [X]: sign(stranger)}, {[X]: signed[A], [B]: signed[B]},
    {...signed, [A]: duplicate.toXDR()}, {...signed, [A]: signed[B]}, {...signed, [A]: 'garbage'},
    {...signed, [A]: sign(a, unsigned, 'unrelated offline test network')},
    {...signed, [A]: forged.toXDR()}, {...signed, [A]: unsigned}
  ]) assert.throws(() => merge(replies))
  assert.throws(() => verifyReply(unsigned, frozen, X, sign(stranger)))
  assert.throws(() => combine(unsigned, '0'.repeat(64), signed))
})
test('reject one-unit underpayment or overpayment and imprecise decimal inputs', () => {
  assert.equal(units('922337203685.4775807'), 9223372036854775807n)
  for (const bad of ['0', 1.2, '-1', '01', '1e2', '0.00000001', '922337203685.4775808']) {
    assert.throws(() => units(bad))
  }
  for (const total of ['10.0000001', '9.9999999']) assert.throws(() => review(unsigned, {...intent, total}))
})
test('master-only policy rejects extra signers, disabled master and insufficient weight', () => {
  const record = { account_id: A, signers: [{ key: A, weight: 1, type: 'ed25519_public_key' }],
    thresholds: { low_threshold: 0, med_threshold: 0 } }
  checkSignerAccount(A, record)
  assert.throws(() => checkSignerAccount(B, record))
  assert.throws(() => checkSignerAccount(A, {...record, signers: [...record.signers, {key: X}]}))
  record.signers[0].weight = 0
  assert.throws(() => checkSignerAccount(A, record))
  record.signers[0].weight = 1
  record.thresholds.med_threshold = 2
  assert.throws(() => checkSignerAccount(A, record))
})
