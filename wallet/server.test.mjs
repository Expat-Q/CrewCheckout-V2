import test from 'node:test'
import assert from 'node:assert/strict'
import * as sdk from '@stellar/stellar-sdk'
import {walletTest} from './server.mjs'

test('Local verifier with SDK keys only, B first, replay and wrong signer rejected', () => {
  const [a,b,c]=Array.from({length:3},()=>sdk.Keypair.random())
  const lab=walletTest(a.publicKey(),b.publicKey())
  function reply(key) {
    const tx=sdk.TransactionBuilder.fromXDR(lab.fixtureData.unsigned,sdk.Networks.TESTNET)
    tx.sign(key)
    return {address:key.publicKey(),signed:tx.toXDR()}
  }
  assert.throws(()=>lab.accept(reply(c)))
  assert.equal(lab.accept(reply(b)).count,1)
  assert.throws(()=>lab.accept(reply(b)))
  assert.equal(lab.accept(reply(a)).count,2)
  assert.deepEqual(Object.keys(lab.status()),['hash','count'])
})
