import test from 'node:test'
import assert from 'node:assert/strict'
import { canUseTestnet, sandboxUrl } from '../service/deployment.mjs'
test('Managed and database deployments require explicit sandbox role', () => {
  assert.equal(canUseTestnet({}), true)
  for (const env of [{ VERCEL: '1' }, { DATABASE_URL: 'postgres://example' }]) {
    for (const role of [undefined, 'mainnet', 'live', 'testnet', '']) {
      assert.equal(canUseTestnet({ ...env, CREW_ENVIRONMENT: role }), false)
    }
    assert.equal(canUseTestnet({ ...env, CREW_ENVIRONMENT: 'sandbox' }), true)
  }
})
test('Sandbox return link only uses a configured HTTPS origin', () => {
  for (const v of [
    'https://foo.test/#pay/secret',
    'http://foo.test',
    'https://a@foo.test',
    'javascript:alert(0)',
    'https://foo.test/t',
    'https://foo.test/?foo',
  ])
    assert.equal(sandboxUrl({ CREW_SANDBOX_ORIGIN: v }), null)
  assert.equal(
    sandboxUrl({ CREW_SANDBOX_ORIGIN: 'https://foo.test/' }),
    'https://foo.test/sandbox',
  )
})
