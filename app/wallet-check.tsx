import { useEffect, useState } from 'react'
import {
  allowFriendbot,
  assetLabel,
  isMainnet,
  issuer,
  net,
  networkHeaders,
  networkLabel,
  short,
  units,
  wallet,
  walletPrompt,
} from './core'
import { isPasskeyActive } from './passkey-wallet'
import { CopyButton } from './ui'
import './wallet-check.css'

const MAINNET_USDC_ISSUER =
  'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'

export function SetupSteps({
  payer,
  personal = false,
  mode = 'testnet',
}: {
  payer: boolean
  personal?: boolean
  mode?: 'testnet' | 'mainnet'
}) {
  if (mode === 'mainnet') {
    return (
      <div className="testSteps">
        <ol>
          <li>
            Unlock{' '}
            <a
              href="https://varialwallet.com/"
              target="_blank"
              rel="noreferrer"
            >
              Varial
            </a>{' '}
            and switch to <b>Stellar Mainnet</b>.
          </li>
          <li>
            Hold at least <b>2 XLM</b> for reserves and network fees.
          </li>
          <li>
            {payer
              ? personal
                ? 'Skip this if you pay with another asset. '
                : 'Optional for other payment assets. Needed to receive USDC refunds. '
              : ''}
            Click <b>Enable USDC</b> (or add issuer below):
            <code>{MAINNET_USDC_ISSUER}</code>
            <CopyButton value={MAINNET_USDC_ISSUER} label="Copy issuer" />
          </li>
        </ol>
      </div>
    )
  }
  return (
    <div className="testSteps">
      <ol>
        <li>
          Unlock{' '}
          <a href="https://varialwallet.com/" target="_blank" rel="noreferrer">
            Varial
          </a>{' '}
          and switch to <b>Stellar Testnet</b>.
        </li>
        <li>
          Click <b>Get free test XLM</b> (or use{' '}
          <a
            href="https://lab.stellar.org/account/fund"
            target="_blank"
            rel="noreferrer"
          >
            Stellar Lab
          </a>
          ).
        </li>
        <li>
          {payer
            ? personal
              ? 'Skip this if you pay with another asset. '
              : 'Optional for other payment assets. Needed to receive USDC refunds. '
            : ''}
          Click <b>Enable USDC</b> (or add issuer below):
          <code>{issuer}</code>
          <CopyButton value={issuer} label="Copy issuer" />
        </li>
      </ol>
    </div>
  )
}

export function DeviceCheck({ payer }: { payer?: boolean } = {}) {
  const [status, set] = useState('Checking for the Varial browser extension…')
  const [retry, again] = useState(0)
  useEffect(() => {
    let active = true
    async function run() {
      if (!window.isSecureContext)
        return 'Use your original HTTPS checkout link.'
      if (isPasskeyActive())
        return 'Passkey wallet active on ' + networkLabel + '.'
      if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))
        return 'Mobile browser detected. Use a Passkey or open on desktop with Varial.'
      const api = await import('@stellar/varial-sdk')
      if (!(await api.isConnected()).isConnected)
        return 'Extension unavailable. This browser cannot sign. Open the original link on a desktop with Varial.'
      const info = await api.getNetwork()
      if (!info.networkPassphrase) return 'Unlock Varial to check your network.'
      return info.networkPassphrase === net
        ? 'Varial detected on ' + networkLabel + '.'
        : 'Switch Varial to ' + networkLabel + ' before connecting.'
    }
    const fallback =
      'Could not detect Varial. Unlock the extension in a desktop browser.'
    const timer = window.setTimeout(() => {
      active = false
      set(fallback)
    }, 6000)
    run()
      .catch(() => fallback)
      .then((value) => {
        if (active) set(value)
        window.clearTimeout(timer)
      })
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [retry])
  return (
    <div className="deviceCheck">
      <span role="status">{status}</span>{' '}
      {!status.startsWith('Checking') &&
        !status.startsWith('Varial detected') &&
        !status.startsWith('Passkey wallet active') && (
          <>
            {payer !== undefined && status.includes('unavailable') && (
              <div className="deviceHelp">
                <a
                  href="https://varialwallet.com/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Get Varial for desktop ↗
                </a>
                {!isMainnet && (
                  <a
                    href={payer ? '#buyer' : '#demo/2'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Practice without a wallet ↗
                  </a>
                )}
              </div>
            )}
            <button
              type="button"
              className="text violet"
              onClick={() => {
                set('Checking for Varial…')
                again((n) => n + 1)
              }}
            >
              Check again
            </button>
          </>
        )}
    </div>
  )
}

async function setupRequest(
  action: 'fund' | 'prepare' | 'submit',
  address: string,
  signed?: string,
) {
  const response = await fetch('/api/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...networkHeaders() },
    body: JSON.stringify({ action, address, signed }),
    signal: AbortSignal.timeout(48000),
  })
  const info = await response.json()
  if (!response.ok) throw Error(info?.error || 'Recheck funds before retrying.')
  return info
}
async function setupWallet(address: string, fund: boolean) {
  const connected = await wallet()
  if (connected.address !== address)
    throw Error('Wallet changed. Reconnect the original account first.')
  if (fund) {
    await setupRequest('fund', address)
    return
  }
  const { sequence, expires, ok, fee } = await setupRequest('prepare', address)
  if (ok) return
  const sdk = await import('@stellar/stellar-sdk/base')
  if (
    !Number.isSafeInteger(expires) ||
    expires <= Date.now() / 1000 ||
    expires > Date.now() / 1000 + 210
  )
    throw Error('Check the time on your device and reconnect.')
  const tx = new sdk.TransactionBuilder(new sdk.Account(address, sequence), {
    networkPassphrase: net,
    fee: typeof fee === 'string' && /^\d+$/.test(fee) ? fee : '100',
    timebounds: { minTime: 0, maxTime: expires },
  })
    .addOperation(
      sdk.Operation.changeTrust({ asset: new sdk.Asset('USDC', issuer) }),
    )
    .build()
  const signed = await walletPrompt(
    connected.api.signTransaction(tx.toXDR(), {
      address,
      networkPassphrase: net,
    }),
  )
  if (
    signed.error ||
    !signed.signedTxXdr ||
    signed.signerAddress !== address ||
    (await wallet()).address !== address
  )
    throw Error(
      'Approval cancelled or wallet changed. No setup transaction sent.',
    )
  const returned = sdk.TransactionBuilder.fromXDR(signed.signedTxXdr, net)
  const expected = tx.hash()
  if (
    !(returned instanceof sdk.Transaction) ||
    returned.signatures.length !== 1 ||
    returned.hash().some((b, i) => b !== expected[i])
  )
    throw Error('Approval differs from the requested setup. Nothing sent.')
  await setupRequest('submit', address, signed.signedTxXdr)
}
export function WalletAction({
  address,
  fund,
  refresh,
}: {
  address: string
  fund: boolean
  refresh: () => void
}) {
  const [busy, wait] = useState(false)
  const [notice, warn] = useState('')
  const usingPasskey = isPasskeyActive()
  const walletName = usingPasskey ? 'your Passkey wallet' : 'Varial'
  const xlmName = isMainnet ? 'XLM' : 'test XLM'
  return (
    <div className="walletAction">
      <b>
        {fund
          ? 'Activate your Testnet wallet'
          : isMainnet
            ? 'Enable USDC'
            : 'Enable test USDC'}
      </b>
      <p>
        {fund
          ? 'Friendbot uses your public address to send free test XLM. No real money is involved.'
          : `Approve one “Change Trust” in ${walletName} for this wallet. No payment is sent. Stellar reserves 0.5 ${xlmName} plus a small network fee.`}
      </p>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={async () => {
          wait(true)
          warn('')
          try {
            await setupWallet(address, fund)
            refresh()
          } catch (e) {
            warn(
              e instanceof Error &&
                ![
                  'AbortError',
                  'TimeoutError',
                  'TypeError',
                  'SyntaxError',
                ].includes(e.name)
                ? e.message
                : 'Setup could not be confirmed. Recheck funds before trying again.',
            )
          } finally {
            wait(false)
          }
        }}
      >
        {busy
          ? fund
            ? 'Activating wallet…'
            : usingPasskey
              ? 'Enabling USDC…'
              : 'Check Varial for approval…'
          : fund
            ? 'Get free test XLM'
            : 'Enable USDC in my wallet'}
      </button>
      {notice && <div role="alert">{notice}</div>}
    </div>
  )
}
type Props = {
  address: string
  asset: string
  assetIssuer?: string
  amount: string
  cap?: string
  count?: number
  index?: number
  merchant?: string
}
export async function checkFunds(data: Props, signal: AbortSignal) {
  const res = await fetch('/api/readiness', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...networkHeaders() },
    body: JSON.stringify(data),
    signal,
  })
  const info = await res.json()
  if (res.ok && info?.ok === true) return ''
  return typeof info?.error === 'string'
    ? info.error
    : 'Unable to check this wallet. Retry in a moment.'
}
export function WalletCheck(
  props: Props & {
    personal?: boolean
    report?: (result: string) => void
    connect?: () => Promise<string | undefined>
  },
) {
  const { connect, report, personal, ...data } = props
  const { asset, address, amount, cap } = data
  const payer = asset !== 'receive'
  const hasPrice = units(amount) > 0n
  const ready =
    address &&
    (asset === 'receive' || asset === 'USDC' || units(cap || '') > 0n)
  const query = JSON.stringify({
    ...data,
    amount: !payer && !hasPrice ? '0.0000002' : amount,
  })
  const [status, set] = useState<{ query: string; error: string }>()
  const [retry, again] = useState(0)
  const [busy, wait] = useState(false)
  useEffect(() => {
    if (!ready) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      const error = await checkFunds(
        JSON.parse(query),
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      ).catch(() => `${networkLabel} check unavailable. Try again.`)
      if (!controller.signal.aborted) set({ query, error })
    }, 450)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [query, retry, ready])
  const current = status?.query === query ? status : undefined
  const fund = allowFriendbot && current?.error.startsWith('Account not found.')
  const enable =
    current?.error.includes('authorized testnet USDC trustline') ||
    current?.error.includes('authorized USDC trustline')
  const outcome = !ready ? '' : !current ? 'Checking wallet…' : current.error
  useEffect(() => {
    report?.(outcome)
  }, [outcome, report])
  return (
    <div className="walletReadiness">
      {!payer && (
        <strong>Receiving wallet {address && '· ' + short(address)}</strong>
      )}
      {!address ? (
        <DeviceCheck payer={payer} />
      ) : (
        <div role="status">
          {!ready ? (
            'Enter your spending limit to check funds.'
          ) : !current ? (
            `Checking your ${networkLabel} account…`
          ) : fund ? (
            'You need test XLM to start using this wallet.'
          ) : enable ? (
            payer ? (
              `Enable ${assetLabel}, then fund your balance. You can also choose XLM.`
            ) : (
              `Allow this wallet to receive ${assetLabel}. This does not add funds.`
            )
          ) : current.error ? (
            <span className="checkIssue">{current.error}</span>
          ) : payer ? (
            'Funds checked. We’ll check again when you join.'
          ) : hasPrice ? (
            'Your trustline has room for this order.'
          ) : (
            `${isMainnet ? 'USDC' : 'Test USDC'} enabled. Enter a price to check capacity.`
          )}
        </div>
      )}
      {address && ready && (fund || enable) && (
        <WalletAction
          key={address + String(fund)}
          address={address}
          fund={!!fund}
          refresh={() => {
            set(undefined)
            again((n) => n + 1)
          }}
        />
      )}
      {address &&
        !isMainnet &&
        current?.error.includes('more testnet USDC') && (
          <a href="https://faucet.circle.com/" target="_blank" rel="noreferrer">
            Get test USDC from Circle ↗
          </a>
        )}
      <div className="walletLinks">
        {connect && !address && (
          <button
            type="button"
            className="text violet"
            disabled={busy}
            onClick={async () => {
              wait(true)
              try {
                await connect()
              } finally {
                wait(false)
              }
            }}
          >
            {busy ? 'Connecting…' : 'Connect receiving wallet'}
          </button>
        )}
        {address && ready && current && (
          <button
            type="button"
            className="text violet"
            onClick={() => {
              set(undefined)
              again((n) => n + 1)
            }}
          >
            Recheck funds
          </button>
        )}
      </div>
      <details>
        <summary>Wallet setup and funding</summary>
        <SetupSteps
          payer={payer}
          personal={personal}
          mode={isMainnet ? 'mainnet' : 'testnet'}
        />
      </details>
    </div>
  )
}

// Only fetch when the buyer asks. The merchant rechecks the actual allocation
// separately before preparing and signing a refund.
export function RefundWallet({
  address,
  amount,
}: {
  address: string
  amount: string
}) {
  const [status, setStatus] = useState('')
  async function check() {
    setStatus('checking')
    try {
      const response = await fetch(
        '/api/wallet-assets?' + new URLSearchParams({ address, amount }),
        {
          headers: networkHeaders(),
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        },
      )
      if (!response.ok) throw Error()
      const { refundReadiness } = await response.json()
      setStatus(refundReadiness || 'unknown')
    } catch {
      setStatus('unknown')
    }
  }
  return (
    <details className="assetInfo">
      <summary>Receiving a refund?</summary>
      <p>
        Refunds go to your original wallet ({short(address)}) in test USDC.
        Check that it can receive up to {amount} USDC.
      </p>
      <div role="status">
        {status === 'ready' &&
          'This wallet is ready. Ask the seller to recheck the refund.'}
        {status === 'memo' &&
          'This wallet requires a memo. Contact the seller because automatic refunds are unavailable.'}
        {status === 'limit' &&
          'Raise your USDC receiving limit in your wallet, then check again.'}
        {status === 'unknown' &&
          'Unable to check this wallet. Try again shortly.'}
        {status === 'trustline' && (
          <WalletAction address={address} fund={false} refresh={check} />
        )}
      </div>
      <button
        type="button"
        disabled={status === 'checking'}
        className="text violet"
        onClick={check}
      >
        {status === 'checking' ? 'Checking…' : 'Check refund eligibility'}
      </button>
    </details>
  )
}
