'use client'
import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Copy,
  Check,
  ExternalLink,
  KeyRound,
  QrCode,
  RefreshCw,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import {
  explorerTxBase,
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
import { exportPasskeySecret, getStoredPasskey } from './passkey-wallet'
import { CopyButton } from './ui'
import { WalletCheck } from './wallet-check'

type BalanceItem = { code: string; issuer?: string; balance: string }
type RecentTx = {
  id: string
  type: string
  direction: 'in' | 'out'
  counterparty?: string
  amount: string
  asset: string
  createdAt: string
  hash: string
}
type WalletData = {
  activated: boolean
  sequence?: string
  usdc: string
  usdcAuthorized?: boolean
  xlm: string
  balances: BalanceItem[]
  recent: RecentTx[]
  reserveXlm: string
  fee: string
}

export function PasskeyWalletPanel({
  address,
  unlock,
  compact = false,
}: {
  address: string
  unlock?: () => Promise<void>
  compact?: boolean
}) {
  const [data, setData] = useState<WalletData | null>(null)
  const [loading, setLoading] = useState(false)
  const [selectedAsset, setSelectedAsset] = useState('USDC')
  const [destination, setDestination] = useState('')
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [successHash, setSuccessHash] = useState('')
  const [secret, setSecret] = useState('')
  const [copiedSecret, setCopiedSecret] = useState(false)
  const [showQr, setShowQr] = useState(false)

  const saved = getStoredPasskey()
  const activeAddr = address || saved?.publicKey || ''

  async function refresh() {
    if (!activeAddr) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...networkHeaders() },
        body: JSON.stringify({ action: 'prepare', address: activeAddr }),
        signal: AbortSignal.timeout(12000),
      })
      const json = await res.json()
      if (!res.ok) throw Error(json.error || 'Could not load balances.')
      setData(json)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [activeAddr])

  async function withdraw() {
    if (busy || !data?.activated || !data.sequence) return
    setBusy(true)
    setError('')
    setSuccessHash('')
    try {
      if (!address && unlock) await unlock()
      const sdk = await import('@stellar/stellar-sdk/base')
      const dest = destination.trim()
      if (!sdk.StrKey.isValidEd25519PublicKey(dest) || dest === activeAddr)
        throw Error('Enter a valid external Stellar G address.')
      if (units(amount) <= 0n)
        throw Error('Enter a positive amount (up to 7 decimal places).')
      if (memo.trim().length > 28)
        throw Error('Memo must be 28 characters or fewer.')

      const current = await wallet()
      if (current.address !== activeAddr)
        throw Error('Unlock your Passkey wallet first.')

      const chosen = data.balances.find((b) => b.code === selectedAsset)
      const sendAsset =
        selectedAsset === 'XLM'
          ? sdk.Asset.native()
          : selectedAsset === 'USDC'
            ? new sdk.Asset('USDC', issuer)
            : chosen?.issuer
              ? new sdk.Asset(chosen.code, chosen.issuer)
              : new sdk.Asset('USDC', issuer)

      const builder = new sdk.TransactionBuilder(
        new sdk.Account(activeAddr, data.sequence),
        {
          networkPassphrase: net,
          fee: data.fee || '100',
          timebounds: {
            minTime: 0,
            maxTime: Math.floor(Date.now() / 1000) + 180,
          },
        },
      ).addOperation(
        sdk.Operation.payment({
          destination: dest,
          asset: sendAsset,
          amount: amount.trim(),
        }),
      )
      if (memo.trim()) builder.addMemo(sdk.Memo.text(memo.trim()))
      const tx = builder.build()

      const signed = await walletPrompt(
        current.api.signTransaction(tx.toXDR(), {
          address: activeAddr,
          networkPassphrase: net,
        }),
      )
      if (signed.error || !signed.signedTxXdr)
        throw Error('Transaction cancelled.')

      const res = await fetch('/api/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...networkHeaders() },
        body: JSON.stringify({
          action: 'submit',
          address: activeAddr,
          signed: signed.signedTxXdr,
        }),
        signal: AbortSignal.timeout(25000),
      })
      const json = await res.json()
      if (!res.ok) throw Error(json.error || 'Transaction failed.')
      setSuccessHash(json.hash)
      setAmount('')
      setMemo('')
      void refresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function revealSecret() {
    setError('')
    try {
      const s = await exportPasskeySecret()
      setSecret(s)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  if (!activeAddr) {
    return (
      <div className="box">
        <b>No Passkey wallet found</b>
        <p>Create or unlock a Passkey wallet first.</p>
      </div>
    )
  }

  const assetChoices =
    data?.balances?.length && data.balances.length > 0
      ? data.balances.map((b) => b.code)
      : ['USDC', 'XLM']

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="card" style={{ display: 'grid', gap: 14 }}>
        <div className="spread">
          <div>
            <small>{networkLabel} · Passkey Wallet</small>
            <h2 style={{ margin: '4px 0 0' }}>Your receiving address</h2>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="sub"
              onClick={() => setShowQr((x) => !x)}
            >
              <QrCode /> {showQr ? 'Hide QR' : 'QR'}
            </button>
            <button
              type="button"
              className="sub"
              disabled={loading}
              onClick={() => void refresh()}
            >
              <RefreshCw /> {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="retainedAddr">
          <div className="spread">
            <small>Public Stellar address</small>
            <CopyButton value={activeAddr} label="Copy address" />
          </div>
          <code>{activeAddr}</code>
        </div>

        {showQr && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 8 }}>
            <QRCodeSVG value={activeAddr} size={180} level="M" marginSize={3} />
          </div>
        )}

        {!address && unlock && (
          <button
            type="button"
            className="primary"
            onClick={() => void unlock()}
          >
            Unlock Passkey to sign transactions
          </button>
        )}

        {data && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 10,
            }}
          >
            {data.balances.length > 0 ? (
              data.balances.map((b) => (
                <div key={b.code + (b.issuer || '')} className="box">
                  <small>{b.code}</small>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
                    {Number(b.balance).toLocaleString(undefined, {
                      maximumFractionDigits: 4,
                    })}
                  </div>
                </div>
              ))
            ) : (
              <div className="box">
                <small>Status</small>
                <div style={{ marginTop: 4 }}>
                  <b>Unactivated</b> —{' '}
                  {isMainnet
                    ? 'Send at least 2 XLM to this address to activate it on Stellar Mainnet.'
                    : 'Click Get free test XLM below to activate.'}
                </div>
              </div>
            )}
          </div>
        )}

        {address && (
          <WalletCheck address={address} asset="receive" amount="" />
        )}
      </div>

      <div className="card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0 }}>Withdraw / Send</h2>
        <div className="options" role="group" aria-label="Send asset">
          {assetChoices.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={selectedAsset === code}
              disabled={busy}
              onClick={() => setSelectedAsset(code)}
            >
              {code}
            </button>
          ))}
        </div>
        <label>
          Destination Stellar address
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="G…"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <div className="pair">
          <label>
            Amount ({selectedAsset})
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </label>
          <label>
            Memo (optional)
            <input
              maxLength={28}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="Exchange memo / note"
            />
          </label>
        </div>
        <button
          type="button"
          className="primary"
          disabled={busy || !data?.activated}
          onClick={() => void withdraw()}
        >
          {busy ? 'Sending…' : 'Send ' + selectedAsset} <ArrowUpRight />
        </button>
        {successHash && (
          <div className="box" role="status">
            <b>Sent!</b>{' '}
            <a
              className="text violet"
              href={explorerTxBase + successHash}
              target="_blank"
              rel="noreferrer"
            >
              View on Stellar Explorer <ExternalLink />
            </a>
          </div>
        )}
      </div>

      {!compact && data && data.recent.length > 0 && (
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0 }}>Recent wallet activity</h2>
          {data.recent.map((tx) => (
            <div key={tx.id} className="linkRow">
              <div>
                <b>
                  {tx.direction === 'in' ? '+' : '-'}
                  {tx.amount} {tx.asset}
                </b>
                <small>
                  {tx.direction === 'in' ? 'From ' : 'To '}
                  {tx.counterparty ? short(tx.counterparty) : 'Stellar'} ·{' '}
                  {new Date(tx.createdAt).toLocaleString()}
                </small>
              </div>
              <a
                className="sub"
                href={explorerTxBase + tx.hash}
                target="_blank"
                rel="noreferrer"
              >
                Explorer <ExternalLink />
              </a>
            </div>
          ))}
        </div>
      )}

      <div className="card" style={{ display: 'grid', gap: 10 }}>
        <h2 style={{ margin: 0 }}>Export to external wallet</h2>
        <small>
          Import your secret key into Varial, Lobstr, or any Stellar wallet.
          Never share this key with anyone.
        </small>
        {!secret ? (
          <button
            type="button"
            className="sub"
            onClick={() => void revealSecret()}
          >
            <KeyRound /> Export secret key (requires passkey)
          </button>
        ) : (
          <>
            <code style={{ wordBreak: 'break-all' }}>{secret}</code>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="sub"
                onClick={async () => {
                  await navigator.clipboard.writeText(secret)
                  setCopiedSecret(true)
                  setTimeout(() => setCopiedSecret(false), 2000)
                }}
              >
                {copiedSecret ? <Check /> : <Copy />}{' '}
                {copiedSecret ? 'Copied' : 'Copy secret key'}
              </button>
              <button
                type="button"
                className="text"
                onClick={() => setSecret('')}
              >
                Hide
              </button>
            </div>
          </>
        )}
      </div>

      {error && <div role="alert">{error}</div>}
    </div>
  )
}
