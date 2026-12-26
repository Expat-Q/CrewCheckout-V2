// Read-only staging check. Each tester runs this in a separate signed-in
// browser context. No login values, orders or personal links are exported.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const [origin, build] = process.argv.slice(2)
assert(
  /^https:\/\/[^/]+$/.test(origin) && new URL(origin).origin === origin,
  'Provide an HTTPS origin',
)
assert(
  /^[0-9a-f]{16}$/.test(build),
  'Provide the expected worker build identifier',
)
const denied = await fetch(origin + '/api/health', {
  redirect: 'manual',
  signal: AbortSignal.timeout(15000),
})
assert(
  [301, 302, 303, 307, 308, 401, 403].includes(denied.status),
  'Check anonymous access before testing',
)
const b = await chromium.launch({
  headless: false,
  executablePath: process.env.CHROME_PATH,
})
try {
  const p = await b.newPage()
  await p.goto(origin)
  console.log(
    'Sign in with your individual staging identity. This check will wait up to three minutes.',
  )
  await p.locator('.front .heroWords').waitFor({ timeout: 180000 })
  assert.equal(new URL(p.url()).origin, origin)
  const health = await p.evaluate(async () => {
    const r = await fetch('/api/health', { cache: 'no-store' })
    return r.ok ? await r.json() : null
  })
  assert(
    health?.ready &&
      health.network === 'Stellar testnet' &&
      health.storage === 'D1' &&
      health.build === build &&
      !health.stale &&
      !health.errors,
    'Staging version, storage or reconciliation check failed',
  )
  console.log(
    'Private gate and signed-in build health passed. Continue with docs/DEVICES.md.',
  )
} finally {
  await b.close()
}
