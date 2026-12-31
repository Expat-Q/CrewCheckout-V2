// Testnet wallet ownership only. A signed message never authorizes a transfer.
// The local pilot has one Node process. Restarting it invalidates outstanding
// challenges. A multi-process deployment needs a shared consume-once store.
import { createHash, randomBytes } from 'node:crypto'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { getNetwork } from './network.mjs'

const localPending = new Map()
const actions = {
  sdkRotate:
    'Replace my Testnet API key. Allow checkout creation and SDK payment status for 7 days. Never share this key.',
  sdkRevoke: 'Revoke my Testnet API key immediately',
  publishEvent: 'Publish ticket types and prices',
  myEvents: 'View my ticket links',
  myTickets: 'Recover my private ticket links',
  reserveTicket: 'Hold one ticket for 15 minutes. No payment.',
  issue: 'Create a merchant invoice',
  personal: 'Create a personal payment link',
  personalHistory: 'View my personal splits',
  receipt: 'Identify my share on a paid order',
  archive: 'Archive my closed order',
  unarchive: 'Return my archived order to history',
  recover: 'Recover my merchant order',
  unlock: 'Unlock my merchant dashboard',
  history: 'View my merchant orders',
  activity: 'View my payment activity',
  join: 'Join a group payment',
  leave: 'Leave this group payment before signing',
  retry: 'Start a new payment attempt',
  cancel: 'Stop collecting this payment',
  deliver: 'Mark this order delivered',
}
const expired =
  'Wallet approval expired or already used. Request a new approval.'
const denied =
  'Wallet approval did not match this request. Check your wallet and try again.'
function requireThat(condition, message = denied, httpStatus = 403) {
  if (!condition)
    throw Object.assign(new Error(message), {
      publicMessage: message,
      httpStatus,
    })
}

function fingerprint(intent) {
  requireThat(
    intent &&
      typeof intent === 'object' &&
      !Array.isArray(intent) &&
      typeof intent.action === 'string' &&
      Object.hasOwn(actions, intent.action) &&
      !Object.hasOwn(intent, 'proof'),
  )
  // Top-level ordering differs between challenge and action requests.
  const values = Object.keys(intent)
    .sort()
    .map((k) => [k, intent[k]])
  return createHash('sha256')
    .update(JSON.stringify(values), 'utf8')
    .digest('hex')
}
function validOrigin(value) {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.origin === value && ['https:', 'http:'].includes(url.protocol)
  } catch {
    return false
  }
}
function display(value) {
  requireThat(
    typeof value === 'string' &&
      value.length <= 120 &&
      !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u.test(value),
    'Check the characters in the order details.',
    400,
  )
  return value
}
function context(intent) {
  const assetName = getNetwork().assetLabel
  const lines = []
  if (intent.reference) lines.push('Order ' + display(intent.reference))
  if (Number.isSafeInteger(intent.attempt))
    lines.push('Attempt ' + intent.attempt)
  if (intent.action === 'personal') {
    lines.push(
      intent.creator === intent.merchant
        ? 'Collect contributions in my wallet'
        : 'Split a payment to another wallet',
      'Recipient ' + display(intent.merchant),
      'Label ' + display(intent.seller),
      'For ' + display(intent.title),
      'Total ' + display(intent.total) + ' ' + assetName,
      'Valid for ' + Number(intent.minutes) + ' minutes',
      'Personal payments are final once settled.',
    )
  }
  if (intent.action === 'publishEvent') {
    lines.push(
      display(intent.title),
      display(intent.venue),
      display(intent.eventDate) +
        ' ' +
        display(intent.eventTime) +
        ' ' +
        display(intent.timeZone),
      intent.salesClose
        ? 'Close sales ' + display(intent.salesClose)
        : 'Close sales 15 minutes before the event',
    )
    if (Array.isArray(intent.tiers))
      for (const t of intent.tiers.slice(0, 5))
        lines.push(
          display(t?.name) +
            ' ' +
            Number(t.capacity) +
            ' at ' +
            display(t.price) +
            ' ' +
            assetName,
        )
  }
  if (intent.action === 'reserveTicket')
    lines.push(
      'Event ' + display(intent.id),
      'Ticket type ' + (Number(intent.tier) + 1),
    )
  if (intent.action === 'issue') {
    lines.push(
      'Seller ' + display(intent.seller),
      'Item ' + display(intent.title),
      'Receive ' + display(intent.total) + ' ' + assetName,
      'Valid for ' + Number(intent.minutes) + ' minutes',
    )
    for (const [key, label] of Object.entries({
      quantity: 'Quantity',
      eventDate: 'Event date',
      delivery: 'Delivery',
      support: 'Support',
      policy: 'Policy',
    })) {
      if (intent[key]) lines.push(label + ' ' + display(intent[key]))
    }
  }
  if (intent.action === 'join') {
    if (intent.merchant) lines.push('Recipient ' + display(intent.merchant))
    if (intent.amount)
      lines.push('Share ' + display(intent.amount) + ' ' + assetName)
    if (intent.asset === 'MULTI') {
      requireThat(
        Array.isArray(intent.legs) &&
          intent.legs.length >= 2 &&
          intent.legs.length <= 3,
        'Review your combined assets.',
        400,
      )
      for (const leg of intent.legs) {
        lines.push(
          'Maximum spend ' +
            display(leg?.cap ?? leg?.amount) +
            ' ' +
            display(leg?.asset) +
            (leg.assetIssuer ? ' (' + display(leg.assetIssuer) + ')' : '') +
            ' for ' +
            display(leg.amount) +
            ' USDC',
        )
      }
    } else if (intent.asset && intent.asset !== 'USDC')
      lines.push(
        'Maximum spend ' + display(intent.cap) + ' ' + display(intent.asset),
      )
    else lines.push('Pay directly in ' + assetName)
    if (intent.feePayer === true)
      lines.push(
        getNetwork().isMainnet
          ? 'You cover the network fee (up to ' +
              Number(intent.feeStroops) +
              ' stroops)'
          : 'You cover a maximum network fee of ' +
              Number(intent.feeStroops) +
              ' stroops',
      )
    else if (intent.feePayer === false)
      lines.push('The first payer covers the network fee')
  }
  return lines
}
export function challenge(intent, signer, origin, pending = localPending) {
  requireThat(
    validOrigin(origin) &&
      typeof signer === 'string' &&
      StrKey.isValidEd25519PublicKey(signer),
  )
  const fingerprintValue = fingerprint(intent)
  const now = Date.now()
  for (const [id, record] of pending)
    if (record.expires <= now) pending.delete(id)
  requireThat(
    pending.size < 1500,
    'Too many outstanding wallet approvals. Please try again shortly.',
    429,
  )
  const nonce = randomBytes(24).toString('base64url')
  const expires = now + 120000
  const network = getNetwork()
  const message = [
    'CrewCheckout / ' +
      (network.isMainnet ? 'Stellar Mainnet' : 'Stellar testnet'),
    origin,
    actions[intent.action],
    'Wallet verification only. No funds will move.',
    ...context(intent),
    'Wallet ' + signer,
    'Network ' + network.passphrase,
    'Expires ' + new Date(expires).toISOString(),
    'Nonce ' + nonce,
    'Request ' + fingerprintValue,
  ].join('\n')
  pending.set(nonce, { origin, signer, message, expires, fingerprintValue })
  return { nonce, message }
}
export function verify(
  intent,
  proof,
  origin,
  expectedAddress,
  pending = localPending,
) {
  const nonce = proof?.nonce
  const record = pending.get(nonce)
  requireThat(record, expired)
  // No asynchronous work between looking up and consuming a nonce.
  pending.delete(nonce)
  requireThat(record.expires > Date.now(), expired)
  requireThat(
    record.origin === origin &&
      record.signer === expectedAddress &&
      proof.signer === expectedAddress &&
      fingerprint(intent) === record.fingerprintValue,
  )
  requireThat(
    typeof proof.signature === 'string' &&
      /^[A-Za-z0-9+/]{86}==$/.test(proof.signature),
  )
  const signature = Buffer.from(proof.signature, 'base64')
  requireThat(
    signature.length === 64 &&
      signature.toString('base64') === proof.signature &&
      Keypair.fromPublicKey(record.signer).verifyMessage(
        record.message,
        signature,
      ),
  )
  return record.signer
}
