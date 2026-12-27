import { useEffect, useState } from 'react'
import { issuer, net, short, units, wallet, walletPrompt } from './core'
import { CopyButton } from './ui'
import './wallet-check.css'

export function SetupSteps({ payer }: { payer: boolean }) {
  return (
    <div className="testSteps">
      <ol>
        <li>
          Install the desktop browser extension from{' '}
          <a href="https://varialwallet.com/" target="_blank" rel="noreferrer">
            Varial
          </a>
          . Unlock a separate single-signer account and select{' '}
          <b>Stellar Testnet</b>.
        </li>
        <li>
          For a new wallet, select Get free test XLM. You can also use your
          public G address in{' '}
          <a
            href="https://lab.stellar.org/account/fund"
            target="_blank"
            rel="noreferrer"
          >
            Stellar Lab
          </a>{' '}
          to fund a new account with test XLM. Never enter secret keys or
          recovery words on a website.
        </li>
        <li>
          {payer ? 'Paying in XLM? Skip this step. ' : ''}Choose Enable USDC in
          my wallet and approve the setup. To set up manually, add test USDC in
          your wallet using this issuer. This creates a trustline
          {payer ? '.' : ' that needs room for the full order.'}
          <code>{issuer}</code>
          <CopyButton value={issuer} label="Copy issuer" />
          {payer && (
            <p>
              For test USDC, select Stellar Testnet at{' '}
              <a
                href="https://faucet.circle.com/"
                target="_blank"
                rel="noreferrer"
              >
                Circle’s faucet
              </a>{' '}
              if available.
            </p>
          )}
        </li>
        <li>
          Return to this tab and reconnect. If you changed accounts, use Wallet
          to reconnect first.
        </li>
      </ol>
      <a href={payer ? '#buyer' : '#demo/2'} target="_blank" rel="noreferrer">
        Practice in a new tab without a wallet ↗
      </a>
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
      const api = await import('@stellar/varial-sdk')
      if (!(await api.isConnected()).isConnected)
        return 'Extension unavailable. This browser cannot sign. Open the original link on a desktop with Varial.'
      const info = await api.getNetwork()
      if (!info.networkPassphrase) return 'Unlock Varial to check your network.'
      return info.networkPassphrase === net
        ? 'Varial detected on Stellar Testnet.'
        : 'Switch Varial to Stellar Testnet before connecting.'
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
        !status.startsWith('Varial detected') && (
          <>
            {payer !== undefined && (
              <div className="deviceHelp">
                <a
                  href="https://varialwallet.com/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Get Varial for desktop ↗
                </a>
                <a
                  href={payer ? '#buyer' : '#demo/2'}
                  target="_blank"
                  rel="noreferrer"
                >
                  Practice without a wallet ↗
                </a>
                {payer && (
                  <span>
                    Keep your invite private. Open the original link on your own
                    computer.
                  </span>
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
    headers: { 'Content-Type': 'application/json' },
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
  const { sequence, expires, ok } = await setupRequest('prepare', address)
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
    fee: '100',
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
function WalletAction({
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
  return (
    <div className="walletAction">
      <b>{fund ? 'Activate your Testnet wallet' : 'Enable test USDC'}</b>
      <p>
        {fund
          ? 'Friendbot uses your public address to send free test XLM. No real money is involved.'
          : 'Approve one “Change Trust” in Varial for this wallet. No payment is sent. Stellar reserves 0.5 test XLM and charges a 0.00001 XLM fee.'}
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
  asset: 'receive' | 'XLM' | 'USDC'
  amount: string
  cap?: string
  count?: number
  index?: number
  merchant?: string
}
export async function checkFunds(data: Props, signal: AbortSignal) {
  const res = await fetch('/api/readiness', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
    report?: (result: string) => void
    connect?: () => Promise<string | undefined>
  },
) {
  const { connect, report, ...data } = props
  const { asset, address, amount, cap } = data
  const payer = asset !== 'receive'
  const hasPrice = units(amount) > 0n
  const ready = address && (asset !== 'XLM' || units(cap || '') > 0n)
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
      ).catch(() => 'Testnet check unavailable. Try again.')
      if (!controller.signal.aborted) set({ query, error })
    }, 450)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [query, retry, ready])
  const current = status?.query === query ? status : undefined
  const fund = current?.error.startsWith('Account not found.')
  const enable = current?.error.includes('authorized testnet USDC trustline')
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
            'Enter your XLM limit to check funds.'
          ) : !current ? (
            'Checking your Testnet account…'
          ) : fund ? (
            'You need test XLM to start using this wallet.'
          ) : enable ? (
            payer ? (
              'Enable test USDC, then fund your balance. You can also choose XLM.'
            ) : (
              'Allow this wallet to receive test USDC. This does not add funds.'
            )
          ) : current.error ? (
            <span className="checkIssue">{current.error}</span>
          ) : payer ? (
            'Funds checked. We’ll check again when you join.'
          ) : hasPrice ? (
            'Your trustline has room for this order.'
          ) : (
            'Test USDC enabled. Enter a price to check capacity.'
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
      {address && current?.error.includes('more testnet USDC') && (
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
        <SetupSteps payer={payer} />
      </details>
    </div>
  )
}
