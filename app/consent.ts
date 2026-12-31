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
    ...(v.kind === 'personal' || v.kind === 'collection'
      ? [v.kind, v.creator]
      : []),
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
    s.asset && s.asset !== 'USDC' ? s.cap : s.amount,
    s.address,
    ...(s.assetIssuer || s.path || s.legs
      ? [s.assetIssuer, s.path, s.legs]
      : []),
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
        'These payment details differ from your original approval. Stop and check the original request.',
      )
    return
  }
  const s = v.shares[v.me]
  const lines = [
    'This tab has no saved approval. Verify these details with your original invitation before signing.',
    v.title + ' · ' + v.reference,
    ...(v.kind === 'personal' || v.kind === 'collection'
      ? [
          'Organizer wallet: ' + v.creator,
          'Personal payment. No CrewCheckout refunds. Confirm the recipient independently.',
        ]
      : []),
    v.seller + ' · ' + v.merchant,
    'Your share is ' + s.amount + ' of ' + v.total + ' USDC.',
    s.legs
      ? s.legs
          .map(
            (l) =>
              'Maximum ' +
              (l.cap ?? l.amount) +
              ' ' +
              l.asset +
              (l.assetIssuer ? ' (' + l.assetIssuer + ')' : '') +
              ' for ' +
              l.amount +
              ' USDC',
          )
          .join(' · ')
      : s.asset && s.asset !== 'USDC'
        ? 'Maximum spend ' + s.cap + ' ' + s.asset + '.'
        : 'Pay directly in USDC.',
    v.me === 0
      ? 'Network fee ' +
        ((v.fee ? Number(v.fee) : v.shares.length * 100) / 1e7).toFixed(7) +
        ' XLM.'
      : 'No network fee for your wallet.',
    'Do these details match?',
  ]
  const confirmed = await confirmInDialog(lines)
  if (!confirmed) throw Error('Review cancelled. No signature was sent.')
}

function confirmInDialog(lines: string[]): Promise<boolean> {
  if (
    typeof document === 'undefined' ||
    typeof HTMLDialogElement === 'undefined'
  ) {
    return Promise.resolve(
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(lines.join('\n\n'))
        : false,
    )
  }
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.style.cssText =
      'max-width:460px;width:92%;border:1px solid #d5ded4;border-radius:16px;padding:24px;background:#ffffff;color:#073e34;font-family:Manrope,sans-serif;box-shadow:0 24px 48px rgba(7,62,52,0.22);'
    const title = document.createElement('h2')
    title.textContent = 'Confirm payment details'
    title.style.cssText = 'margin:0 0 12px;font-size:20px;font-weight:700;'
    dialog.appendChild(title)
    for (const line of lines) {
      const p = document.createElement('p')
      p.textContent = line
      p.style.cssText =
        'margin:0 0 10px;font-size:14px;line-height:1.5;word-break:break-word;'
      dialog.appendChild(p)
    }
    const bar = document.createElement('div')
    bar.style.cssText =
      'display:flex;gap:10px;justify-content:flex-end;margin-top:18px;'
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.textContent = 'Cancel'
    cancel.style.cssText =
      'padding:10px 16px;border-radius:9px;border:1px solid #d5ded4;background:#fff;color:#073e34;font-weight:650;cursor:pointer;'
    const ok = document.createElement('button')
    ok.type = 'button'
    ok.textContent = 'Details match · Continue'
    ok.style.cssText =
      'padding:10px 18px;border-radius:9px;border:0;background:#073e34;color:#fff;font-weight:650;cursor:pointer;'
    const finish = (answer: boolean) => {
      dialog.close()
      dialog.remove()
      resolve(answer)
    }
    cancel.onclick = () => finish(false)
    ok.onclick = () => finish(true)
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault()
      finish(false)
    })
    bar.append(cancel, ok)
    dialog.appendChild(bar)
    document.body.appendChild(dialog)
    dialog.showModal()
  })
}
