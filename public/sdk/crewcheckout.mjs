// CrewCheckout Testnet v1 · Node.js 22+ · no runtime dependencies
export class CheckoutError extends Error {
  constructor(message, status, retryAfter) {
    super(message)
    this.name = 'CheckoutError'
    this.status = status
    this.retryAfter = retryAfter
  }
}
export function createCrewCheckout({ apiKey, origin }) {
  if (typeof window !== 'undefined')
    throw Error('Use CrewCheckout on your server only.')
  const merchant = /^cc_test_(G[A-Z2-7]{55})\.[\w-]{32}$/.exec(apiKey)?.[1]
  if (!merchant) throw Error('Set a Testnet API key on your server.')
  const base = new URL(origin)
  if (
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash ||
    !(
      base.protocol === 'https:' ||
      (base.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))
    )
  )
    throw Error('Set your trusted CrewCheckout HTTPS origin.')
  async function request(action, data) {
    const res = await fetch(base.origin + '/api/v1/checkout', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'application/json',
        'X-Crew-Key': apiKey,
        'X-Crew-Network': 'testnet',
      },
      body: JSON.stringify({ ...data, action }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok)
      throw new CheckoutError(
        body?.error || 'Checkout request failed.',
        res.status,
        Number(res.headers.get('retry-after')) || undefined,
      )
    if (
      body?.network !== 'testnet' ||
      body.asset !== 'USDC' ||
      body.merchant !== merchant ||
      body.reference?.toLowerCase() !== data.reference?.toLowerCase() ||
      !/^[-\w]{32}$/.test(body.id) ||
      typeof body.total !== 'string' ||
      typeof body.confirmed !== 'boolean' ||
      typeof body.canFulfill !== 'boolean' ||
      (body.canFulfill &&
        (!body.confirmed || body.refundPending || body.refunded !== '0')) ||
      (body.confirmed &&
        (!Number.isSafeInteger(body.ledger) ||
          body.ledger < 1 ||
          body.status !== 'settled' ||
          !/^[0-9a-f]{64}$/.test(body.hash)))
    )
      throw Error('Unexpected checkout response.')
    const { leader, ...order } = body
    if (action === 'create' && leader) {
      if (!/^[-\w]{32}$/.test(leader)) throw Error('Invalid checkout link.')
      order.url = base.origin + '/sandbox#lead/' + body.id + '/' + leader
    }
    return order
  }
  return Object.freeze({
    createCheckout: (order) => request('create', order),
    getPayment: (reference) => request('status', { reference }),
  })
}
