// Bound work in one pilot process. The random identifier lives for one minute
// and never grants access. Dropping cookies bypasses the browser budget but
// never the process budget. Do not trust forwarding headers as client identity.
import { randomBytes } from 'node:crypto'

export function pilotLimits(budgets, now = Date.now, browser = budgets) {
  let minute = -1
  const clients = new Map()
  const scope = Object.hasOwn(budgets, 'readiness')
    ? 'readiness'
    : Object.hasOwn(budgets, 'quote')
      ? 'quote'
      : 'pilot'
  let remaining
  return function permit(action, req) {
    const current = Math.floor(now() / 60000)
    if (current !== minute) {
      minute = current
      clients.clear()
      remaining = { ...budgets }
    }
    if (!Object.hasOwn(budgets, action) || remaining[action] <= 0)
      return { allowed: false }
    // Server requests have no browser cookie. Charge the merchant separately
    // once the API key has been checked by the integration store.
    if (action === 'sdkCreate' || action === 'sdkStatus') {
      remaining[action]--
      return { allowed: true }
    }
    let id = req.headers
      .get('cookie')
      ?.split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith('crew_' + scope + '='))
      ?.split('=')[1]
    let cookie
    if (!clients.has(id)) {
      id = randomBytes(18).toString('base64url')
      cookie =
        'crew_' +
        scope +
        '=' +
        id +
        '; Path=/api/; Max-Age=60; HttpOnly; SameSite=Strict' +
        (new URL(req.url).protocol === 'https:' ? '; Secure' : '')
      clients.set(id, {})
    }
    const usage = clients.get(id)
    usage[action] = (usage[action] ?? 0) + 1
    if (usage[action] > Math.ceil(browser[action] / 4))
      return { allowed: false }
    remaining[action]--
    return { allowed: true, cookie }
  }
}
