import { randomBytes } from 'node:crypto'
import { createStore } from '../../service/store.mjs'
import { createGateway } from '../../service/gateway.mjs'
import * as stellar from '../../service/stellar.mjs'
import { transact } from '../../edge/coordinator.mjs'

const origin = 'https://local.example'
// Shared by test workers against a single disposable loopback database.
const installationKey = process.env.CREW_PERSONAL_TEST_DATABASE_URL
  ? 'ab'.repeat(32)
  : randomBytes(32).toString('hex')
export const key = () => randomBytes(24).toString('base64url')
export function harness(t, DB) {
  if (DB) {
    const env = { DB, CREW_ORDER_KEY: installationKey }
    return (intent, cookie = '') => transact(env, intent, origin, cookie)
  }
  const store = createStore(stellar, ':memory:')
  t.after(() => store.close())
  const gateway = createGateway(store)
  return (intent, cookie = '') => gateway(intent, origin, cookie)
}

export function proofs(run) {
  async function prove(intent, signer) {
    const address = signer.publicKey()
    const {
      body: { nonce, message },
    } = await run({ action: 'challenge', intent, signer: address })
    const signature = Buffer.from(signer.signMessage(message)).toString(
      'base64',
    )
    return run({ ...intent, proof: { nonce, signer: address, signature } })
  }

  return prove
}
