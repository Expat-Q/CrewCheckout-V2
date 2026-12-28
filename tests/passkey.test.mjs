import assert from 'node:assert/strict'
import test from 'node:test'
import { Keypair, Networks, TransactionBuilder, Account, Operation, Asset } from '@stellar/stellar-sdk'
import { deriveKeypairFromPrf } from '../service/passkey-crypto.mjs'

test('Passkey PRF derives deterministic Ed25519 Stellar G-address and SEP-53 message proof', async () => {
  const prf = new Uint8Array(32).fill(7)
  const kp1 = await deriveKeypairFromPrf(prf)
  const kp2 = await deriveKeypairFromPrf(prf)

  assert.equal(kp1.publicKey(), kp2.publicKey())
  assert.match(kp1.publicKey(), /^G[A-Z2-7]{55}$/)
  assert.equal(kp1.secret(), kp2.secret())

  // Verify SEP-53 message signature matches service/identity.mjs verification.
  const msg = 'CrewCheckout / Stellar Mainnet\nhttps://example.com\nCreate a merchant invoice'
  const sig = kp1.signMessage(msg)
  assert.equal(Keypair.fromPublicKey(kp1.publicKey()).verifyMessage(msg, sig), true)

  // Verify transaction signing works cleanly.
  const tx = new TransactionBuilder(new Account(kp1.publicKey(), '10'), {
    networkPassphrase: Networks.PUBLIC,
    fee: '100',
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 180 },
  })
    .addOperation(
      Operation.payment({
        destination: Keypair.random().publicKey(),
        asset: Asset.native(),
        amount: '1',
      }),
    )
    .build()
  tx.sign(kp1)
  assert.equal(tx.signatures.length, 1)
})

test('Passkey PRF rejects short/invalid PRF output', async () => {
  await assert.rejects(
    () => deriveKeypairFromPrf(new Uint8Array(8)),
    /too short/,
  )
})
