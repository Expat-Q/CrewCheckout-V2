import test from 'node:test'
import assert from 'node:assert/strict'
import { pilotLimits } from '../service/pilot-limits.mjs'
test('Pilot counters isolate browsers, maintain process cap without cookies and reset after a minute', () => {
  let time = 0
  const allow = pilotLimits({ issue: 8 }, () => time)
  const req = (cookie = '') =>
    new Request('https://pilot.test/api/crew', { headers: { cookie } })
  const first = allow('issue', req())
  assert.ok(first.allowed)
  assert.match(first.cookie, /HttpOnly; SameSite=Strict; Secure/)
  assert.ok(allow('issue', req(first.cookie)).allowed)
  assert.equal(allow('issue', req(first.cookie)).allowed, false)
  for (let i = 0; i < 6; i++) assert.ok(allow('issue', req()).allowed)
  assert.equal(allow('issue', req()).allowed, false)
  time = 60000
  assert.ok(allow('issue', req(first.cookie)).allowed)
})
