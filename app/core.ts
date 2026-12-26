import { checkConsent } from './consent'
export type Share = {
  needsChange?: boolean
  spent?: string
  joined?: boolean
  expected?: string
  generation?: number
  name: string
  amount: string
  address?: string
  asset?: 'USDC' | 'XLM'
  cap?: string
  signed?: boolean
}
export type View = {
  revision?: number
  confirmedAt?: number
  receivedAt?: number
  eventDate?: string
  quantity?: string
  delivery?: string
  support?: string
  policy?: string
  seller: string
  reference: string
  leader?: string
  attempt?: number
  uncertain?: boolean
  delivered?: boolean
  blocker?: string
  checkedLedger?: number
  lastChecked?: number
  escalated?: boolean
  serverTime?: number
  id: string
  title: string
  total: string
  merchant: string
  expires: number
  me: number
  shares: Share[]
  status: string
  unsigned?: string
  hash?: string
  maxTime?: number
  fee?: string
  ledger?: number
  message?: string
  invites?: string[]
}
export const issuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'
export const net = 'Test SDF Network ; September 2015'
export function units(s: string) {
  if (!/^(0|[1-9]\d{0,11})(\.\d{1,7})?$/.test(s)) return 0n
  const [w, f = ''] = s.split('.')
  const n = BigInt(w + f.padEnd(7, '0'))
  return n <= 9223372036854775807n ? n : 0n
}
export function decimal(n: bigint) {
  return (
    (n < 0n ? '-' : '') +
    (n < 0n ? -n : n)
      .toString()
      .padStart(8, '0')
      .replace(/(\d{7})$/, '.$1')
      .replace(/0+$/, '')
      .replace(/\.$/, '')
  )
}
export function money(s: string) {
  const [a, b = ''] = decimal(units(s)).split('.')
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + b.padEnd(2, '0')
}
export function divide(total: string, count: number) {
  const n = units(total),
    c = BigInt(count)
  const step = n >= 100000n * c && n % 100000n === 0n ? 100000n : 1n
  return Array.from({ length: count }, (_, i) =>
    decimal((n / step / c + (BigInt(i) < (n / step) % c ? 1n : 0n)) * step),
  )
}
export function short(s: string) {
  return s.slice(0, 6) + '…' + s.slice(-5)
}
export class CheckoutError extends Error {
  readonly status: number
  readonly retryAfterMs: number
  constructor(message: string, status: number, retryAfterMs = 0) {
    super(message)
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}

function retryDelay(response: Response) {
  const header = response.headers.get('Retry-After')?.trim()
  if (header) {
    const delay = /^\d+$/.test(header)
      ? Number(header) * 1000
      : Date.parse(header) - Date.now()
    if (Number.isFinite(delay) && delay > 0) return Math.min(2147483647, delay)
  }
  return response.status === 429 ? 60000 : 0
}

export async function call(action: string, payload: object) {
  const r = await fetch('/api/crew', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
    signal: AbortSignal.timeout(45000),
  }).catch(() => {
    throw new CheckoutError(
      'Connection interrupted. Check your order before trying again.',
      0,
    )
  })
  const result = await r.json().catch(() => null)
  if (!r.ok || !result || typeof result !== 'object' || result.error)
    throw new CheckoutError(
      r.status === 429
        ? 'Too many requests. Wait before trying again.'
        : (typeof result?.error === 'string' && result.error) ||
            'Could not read the response. Check the existing order before trying again.',
      r.ok ? 502 : r.status,
      retryDelay(r),
    )
  if (result.serverTime) result.receivedAt = performance.now()
  return result
}
// Never retry a signature automatically. Ignore late responses after timeout.
export async function walletPrompt<T>(
  task: Promise<T>,
  seconds = 90,
): Promise<T> {
  let timeout = 0
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(
          () =>
            reject(
              Error(
                'Wallet timed out. Close any old prompt, reconnect and review before retrying.',
              ),
            ),
          seconds * 1000,
        )
      }),
    ])
  } finally {
    window.clearTimeout(timeout)
  }
}
export function wallet(request = false) {
  return walletPrompt(readWallet(request), request ? 60 : 12)
}
async function readWallet(request: boolean) {
  const api = await import('@stellar/varial-sdk')
  if (!(await api.isConnected()).isConnected)
    throw Error(
      'Varial (formerly Freighter) is unavailable. Enable the extension and select Stellar Testnet.',
    )
  const { address, error } = request
    ? await api.requestAccess()
    : await api.getAddress()
  if (!address || error)
    throw Error('Wallet access was declined. Please reconnect.')
  if ((await api.getNetwork()).networkPassphrase !== net)
    throw Error('Switch Varial to Stellar Testnet and reconnect.')
  return { address, api }
}
export async function approve(v: View, expected: string) {
  const sdk = await import('@stellar/stellar-sdk/base')
  const { address, api } = await wallet()
  if (
    !v.unsigned ||
    address !== expected ||
    v.shares[v.me]?.address !== address
  )
    throw Error('Connect the wallet you used to join.')
  const tx = sdk.TransactionBuilder.fromXDR(v.unsigned, net)
  const reject = () => {
    throw Error('Transaction differs from the reviewed checkout. Do not sign.')
  }
  if (!(tx instanceof sdk.Transaction)) throw Error('Unexpected envelope type')
  const reviewedHash = tx.hash()
  const hash = Array.from(reviewedHash, (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  const now = v.serverTime
    ? v.serverTime +
      Math.floor(
        (performance.now() - (v.receivedAt ?? performance.now())) / 1000,
      )
    : Math.floor(Date.now() / 1000)
  if (
    v.shares.length < 1 ||
    v.shares.length > 5 ||
    new Set(v.shares.map((s) => s.address)).size !== v.shares.length ||
    v.shares.some((s) => s.address === v.merchant) ||
    v.hash !== hash ||
    tx.source !== v.shares[0].address ||
    tx.signatures.length ||
    tx.memo.type !== 'none' ||
    Number(tx.timeBounds?.maxTime) !== v.maxTime ||
    !v.maxTime ||
    v.maxTime <= now ||
    v.maxTime > Math.min(v.expires, now + 300) ||
    tx.operations.length !== v.shares.length ||
    Number(tx.fee) !== 100 * v.shares.length ||
    v.shares.reduce((a, s) => a + units(s.amount), 0n) !== units(v.total)
  )
    reject()
  tx.operations.forEach((op, i) => {
    const s = v.shares[i]
    if (op.source !== s.address || !units(s.amount)) reject()
    if (op.type === 'payment') {
      if (
        s.asset !== 'USDC' ||
        op.destination !== v.merchant ||
        op.asset.code !== 'USDC' ||
        op.asset.issuer !== issuer ||
        units(op.amount) !== units(s.amount)
      )
        reject()
    } else if (op.type === 'pathPaymentStrictReceive') {
      if (
        s.asset !== 'XLM' ||
        op.destination !== v.merchant ||
        op.destAsset.code !== 'USDC' ||
        op.destAsset.issuer !== issuer ||
        units(op.destAmount) !== units(s.amount) ||
        !op.sendAsset.isNative() ||
        op.path.length ||
        units(op.sendMax) !== units(s.cap || '')
      )
        reject()
    } else reject()
  })
  await checkConsent(v, address)
  const signed = await walletPrompt(
    api.signTransaction(v.unsigned, { networkPassphrase: net, address }),
    Math.min(90, (v.maxTime ?? now) - now),
  )
  const returned =
    signed.signedTxXdr &&
    sdk.TransactionBuilder.fromXDR(signed.signedTxXdr, net)
  if (
    returned &&
    (!(returned instanceof sdk.Transaction) ||
      returned.hash().some((byte, i) => byte !== reviewedHash[i]) ||
      returned.signatures.length !== 1)
  )
    reject()
  if (
    signed.error ||
    !signed.signedTxXdr ||
    signed.signerAddress !== address ||
    (await wallet()).address !== address
  )
    throw Error('No signature accepted. Check the wallet and try again.')
  return signed.signedTxXdr
}
