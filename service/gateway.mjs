// Authentication boundary for the HTTP API. Store functions are internal only.
import { randomBytes } from 'node:crypto'
import { challenge, verify } from './identity.mjs'
import { getNetwork } from './network.mjs'
function requireThat(ok, message, status = 403) {
  if (!ok)
    throw Object.assign(new Error(message), {
      publicMessage: message,
      httpStatus: status,
    })
}
export const limits = Object.freeze({
  issue: 30,
  challenge: 320,
  unlock: 60,
  history: 60,
  activity: 60,
  recover: 60,
  archive: 60,
  unarchive: 60,
  receipt: 60,
  logout: 60,
  allocate: 60,
  start: 60,
  revise: 60,
  leave: 90,
  requestChange: 90,
  join: 180,
  replace: 60,
  sign: 120,
  get: 1500,
  cancel: 60,
  deliver: 60,
  prepareRefund: 30,
  submitRefund: 30,
  retry: 30,
})
export function createGateway(
  store,
  now = Date.now,
  sessions = new Map(),
  pending,
) {
  const lifetime = 30 * 60
  return async function run(data, origin, cookie = '') {
    const { proof, ...intent } = data
    const { action, merchant, id, token } = intent
    requireThat(
      typeof action === 'string' && Object.hasOwn(limits, action),
      'Invalid checkout request.',
      400,
    )
    if (action === 'challenge')
      return { body: challenge(data.intent, data.signer, origin, pending) }
    const current = now()
    for (const [key, row] of sessions)
      if (row.expiry <= current) sessions.delete(key)
    const key = cookie.match(/(?:^|;\s*)crew_view=([\w-]{43})(?:;|$)/)?.[1]
    const owner = sessions.get(key)?.address
    function response(body, account) {
      if (!account && action !== 'logout') return { body }
      if (key) sessions.delete(key)
      const value = account ? randomBytes(32).toString('base64url') : ''
      if (account)
        sessions.set(value, {
          address: account,
          expiry: current + lifetime * 1000,
        })
      return {
        body,
        cookie:
          'crew_view=' +
          value +
          '; Path=/api/crew; Max-Age=' +
          (account ? lifetime : 0) +
          '; HttpOnly; SameSite=Strict' +
          (origin.startsWith('https:') ? '; Secure' : ''),
      }
    }
    if (action === 'logout') return response({ ok: true })
    if (['issue', 'recover', 'history'].includes(action)) {
      requireThat(
        typeof merchant === 'string' && merchant.length === 56,
        'Use your receiving wallet.',
      )
      const prove = action === 'issue' || owner !== merchant || !!proof
      if (prove) verify(intent, proof, origin, merchant, pending)
      if (action === 'history') {
        const { offset = 0 } = intent
        requireThat(
          Number.isSafeInteger(offset) && offset >= 0 && offset <= 1000000,
          'Check the order page.',
          400,
        )
        const orders = store.history(merchant, offset, 31)
        const summary =
          typeof store.summary === 'function'
            ? await store.summary(merchant)
            : undefined
        return response(
          {
            orders: orders.slice(0, 30),
            hasMore: orders.length > 30,
            ...(summary ? { summary } : {}),
          },
          prove ? merchant : null,
        )
      }
      return response(await store.handle(intent), prove ? merchant : null)
    }
    if (action === 'activity') {
      const { payer, offset = 0, before } = intent
      requireThat(
        typeof payer === 'string' && payer.length === 56,
        'Connect your wallet to view activity.',
      )
      requireThat(
        Number.isSafeInteger(offset) &&
          offset >= 0 &&
          offset <= 1000000 &&
          (before === undefined ||
            (offset === 0 &&
              typeof before === 'string' &&
              /^[A-Za-z0-9_-]{32}$/.test(before))),
        'Check the activity page.',
        400,
      )
      const prove = owner !== payer || !!proof
      if (prove) verify(intent, proof, origin, payer, pending)
      const items = store.activity(payer, offset, 31, before)
      return response(
        {
          items: items.slice(0, 30),
          hasMore: items.length > 30,
          nextCursor: items.length > 30 ? items[29].id : null,
        },
        prove ? payer : null,
      )
    }
    const seller = store.owner(id, token)
    if (
      ['unlock', 'cancel', 'deliver', 'retry', 'archive', 'unarchive'].includes(
        action,
      )
    ) {
      requireThat(seller, 'Only the seller can manage this order.')
      verify(intent, proof, origin, seller, pending)
      if (action === 'unlock') return response({ ok: true }, seller)
      const view = await store.handle({ id, token, action: 'get' })
      requireThat(
        view.reference === intent.reference && view.attempt === intent.attempt,
        'Order changed. Refresh and review this attempt.',
        409,
      )
      return response(await store.handle(intent), seller)
    }
    if (action === 'prepareRefund' || action === 'submitRefund') {
      requireThat(
        seller && owner === seller,
        'Unlock this order with the seller wallet.',
        401,
      )
      return response(await store.handle(intent))
    }
    if (seller) {
      requireThat(
        action === 'get',
        'Use your assigned invitation for this step.',
      )
      requireThat(
        owner === seller,
        'Unlock this order with the seller wallet.',
        401,
      )
    }
    if (action === 'receipt') {
      requireThat(
        typeof intent.address === 'string' && intent.address.length === 56,
        'Verify the paying wallet.',
      )
      verify(intent, proof, origin, intent.address, pending)
      const view = await store.handle({ action: 'get', id, token })
      requireThat(
        view.me === -2 &&
          view.status === 'settled' &&
          view.reference === intent.reference &&
          view.attempt === intent.attempt,
        'Open the original paid checkout.',
      )
      const index = view.shares.findIndex((s) => s.address === intent.address)
      requireThat(
        index >= 0,
        'This wallet did not pay a share. Connect the wallet used for payment.',
      )
      return response({ index })
    }
    if (action === 'leave') {
      requireThat(
        typeof intent.address === 'string' && intent.address.length === 56,
        'Verify your original wallet.',
      )
      verify(intent, proof, origin, intent.address, pending)
    }
    if (action === 'join') {
      requireThat(
        typeof intent.address === 'string' && intent.address.length === 56,
        'Connect your own wallet.',
      )
      verify(intent, proof, origin, intent.address, pending)
      const view = await store.handle({ action: 'get', id, token })
      const index = view.me
      const minFee = index === 0 ? 100 * view.shares.length : 0
      const maxFee =
        index === 0
          ? (getNetwork().isMainnet ? 50000 : 300) * view.shares.length
          : 0
      const feeOk =
        Number.isSafeInteger(intent.feeStroops) &&
        intent.feeStroops >= minFee &&
        intent.feeStroops <= maxFee
      requireThat(
        index >= 0 &&
          view.status === 'open' &&
          intent.reference === view.reference &&
          intent.merchant === view.merchant &&
          intent.attempt === view.attempt &&
          intent.amount === view.shares[index].amount &&
          intent.feePayer === (index === 0) &&
          feeOk,
        'Your invitation changed. Reopen the latest link and review your share.',
        409,
      )
    }
    return response(await store.handle(intent))
  }
}
