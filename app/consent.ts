// The tab keeps only a digest of the reviewed terms. No private URLs or addresses.
import type { View } from './core'
async function digest(data: unknown) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(data)),
  )
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
}
async function record(v: View, address: string) {
  const s = v.shares[v.me]
  const key = 'crew-approval-' + (await digest([v.id, v.attempt, address]))
  const value = await digest([
    v.merchant,
    v.reference,
    v.title,
    v.total,
    v.seller,
    v.eventDate,
    v.quantity,
    v.delivery,
    v.support,
    v.policy,
    v.expires,
    v.me,
    v.shares.length,
    s.amount,
    s.asset,
    s.asset === 'XLM' ? s.cap : s.amount,
    s.address,
  ])
  return { key, value }
}
export async function rememberConsent(
  v: View,
  address: string,
  leave: boolean,
) {
  try {
    const { key, value } = await record(v, address)
    if (leave) sessionStorage.removeItem(key)
    else
      sessionStorage.setItem(key, JSON.stringify({ value, until: v.expires }))
  } catch {}
}
export async function checkConsent(v: View, address: string) {
  const { key, value } = await record(v, address)
  let saved
  try {
    saved = JSON.parse(sessionStorage.getItem(key) || 'null')
  } catch {}
  if (saved) {
    if (saved.value !== value)
      throw Error(
        'These payment details differ from your original approval. Stop and check with the seller.',
      )
    return
  }
  const s = v.shares[v.me]
  if (
    !window.confirm(
      [
        'This tab has no saved approval. Verify these details with your original invitation before signing.',
        v.title + ' · ' + v.reference,
        v.seller + ' · ' + v.merchant,
        'Your share is ' + s.amount + ' of ' + v.total + ' test USDC.',
        s.asset === 'XLM'
          ? 'Maximum spend ' + s.cap + ' XLM.'
          : 'Pay directly in test USDC.',
        v.me === 0
          ? 'Network fee ' +
            ((v.shares.length * 100) / 1e7).toFixed(7) +
            ' XLM.'
          : 'No network fee for your wallet.',
        'Do these details match?',
      ].join('\n\n'),
    )
  )
    throw Error('Review cancelled. No signature was sent.')
}
