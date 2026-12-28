import { rememberConsent } from './consent'
import { call, isMainnet, net, wallet, walletPrompt } from './core'

async function fingerprint(intent: Record<string, unknown>) {
  const values = Object.keys(intent)
    .sort()
    .map((k) => [k, intent[k]])
  const bytes = new TextEncoder().encode(JSON.stringify(values))
  if (!globalThis.crypto?.subtle)
    throw Error(
      'Open CrewCheckout on HTTPS or localhost to verify your wallet.',
    )
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}
export async function authorized(
  action: string,
  payload: object,
  address: string,
) {
  const current = await wallet()
  if (current.address !== address)
    throw Error('Your wallet changed. Reconnect before approving this request.')
  // Snapshot exactly what the JSON transport will send, omitting undefined fields.
  const intent = JSON.parse(JSON.stringify({ ...payload, action }))
  const expected = await fingerprint(intent)
  const { nonce, message } = await call('challenge', {
    intent,
    signer: address,
  })
  if (
    typeof message !== 'string' ||
    typeof nonce !== 'string' ||
    !message.startsWith(
      'CrewCheckout / ' +
        (isMainnet ? 'Stellar Mainnet' : 'Stellar testnet') +
        '\n' +
        location.origin +
        '\n',
    ) ||
    !message.includes('\nWallet ' + address + '\nNetwork ' + net + '\n') ||
    !message.endsWith('\nNonce ' + nonce + '\nRequest ' + expected)
  )
    throw Error(
      'Wallet approval request changed. Refresh the checkout before continuing.',
    )
  const result = await walletPrompt(
    current.api.signMessage(message, { address, networkPassphrase: net }),
  )
  if (
    result.error ||
    !result.signedMessage ||
    result.signerAddress !== address ||
    (await wallet()).address !== address
  )
    throw Error(
      'Wallet verification was declined or the account changed. Reconnect and try again.',
    )
  const signed = result.signedMessage
  const signature =
    typeof signed === 'string' ? signed : btoa(String.fromCharCode(...signed))
  const response = await call(action, {
    ...intent,
    proof: { nonce, signer: address, signature },
  })
  if (action === 'join' || action === 'leave')
    await rememberConsent(response, address, action === 'leave')
  return response
}
