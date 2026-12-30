import { useRef, useState } from 'react'
import { refundPlan } from '../prototype/refund-plan.mjs'
import { reviewRefund } from './refund-review'
import {
  call,
  CheckoutError,
  decimal,
  explorerTxBase,
  isMainnet,
  money,
  net,
  units,
  wallet,
  walletPrompt,
  type View,
} from './core'
import './refund.css'

async function signRefund(view: View) {
  const sdk = await import('@stellar/stellar-sdk/base')
  const { address, api } = await wallet()
  if (isMainnet || net !== sdk.Networks.TESTNET || address !== view.merchant)
    throw Error('Reconnect the seller wallet on Stellar Testnet.')
  const now = view.serverTime
    ? view.serverTime +
      Math.floor(
        (performance.now() - (view.receivedAt ?? performance.now())) / 1000,
      )
    : Math.floor(Date.now() / 1000)
  const tx = await reviewRefund(view, now)
  const digest = tx.hash()
  const signed = await walletPrompt(
    api.signTransaction(tx.toXDR(), {
      address,
      networkPassphrase: sdk.Networks.TESTNET,
    }),
    Math.min(90, view.refund!.maxTime - now),
  )
  if (!signed.signedTxXdr || signed.error || signed.signerAddress !== address)
    throw Error(
      'Refund approval cancelled. This request expires automatically.',
    )
  const returned = sdk.TransactionBuilder.fromXDR(
    signed.signedTxXdr,
    sdk.Networks.TESTNET,
  )
  if (
    !(returned instanceof sdk.Transaction) ||
    returned.hash().some((byte, i) => byte !== digest[i]) ||
    returned.signatures.length !== 1 ||
    !sdk.Keypair.fromPublicKey(address).verify(
      digest,
      returned.signatures[0].signature.value,
    ) ||
    (await wallet()).address !== address
  )
    throw Error(
      'Could not verify the seller signature. Check your wallet and order.',
    )
  return signed.signedTxXdr
}

export function RefundPanel({
  view,
  token,
  personal,
  disabled,
  lock,
  accept,
  unlock,
}: {
  view: View
  token: string
  personal?: string
  disabled: boolean
  lock: (busy: boolean) => void
  accept: (view: View) => void
  unlock: () => void
}) {
  const [amount, setAmount] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [stage, setStage] = useState('')
  const [submitted, setSubmitted] = useState('')
  const inFlight = useRef(false)
  const admin = view.me === -1
  const refunded = units(view.refunded || '0')
  const remaining = units(view.total) - refunded
  const r = view.refund
  const ready = admin && r?.status === 'ready'
  const pending = r?.status === 'pending'
  const canSign = ready && submitted !== r.hash
  const full = remaining <= 0n
  const request = units(amount || '')
  const valid = request > 0n && request <= remaining
  const preview =
    admin && valid && amount && !ready && !pending
      ? refundPlan(view.shares, amount)
      : null
  if (!admin && !pending && !refunded && !units(personal || '0')) return null
  async function run(sign: boolean) {
    if (inFlight.current || disabled || isMainnet || (sign ? !canSign : !valid))
      return
    inFlight.current = true
    lock(true)
    setStage(sign ? 'Check your wallet…' : 'Checking recipients…')
    setError('')
    const key = { id: view.id, token }
    let sent = false
    try {
      let next: View
      if (sign) {
        const signed = await signRefund(view)
        setSubmitted(r!.hash)
        setStage('Checking settlement…')
        sent = true
        next = await call('submitRefund', { ...key, hash: r!.hash, signed })
      } else {
        next = await call('prepareRefund', {
          ...key,
          revision: view.revision,
          amount: decimal(request),
        })
      }
      if (
        next.id !== view.id ||
        next.merchant !== view.merchant ||
        next.me !== -1 ||
        next.hash !== view.hash ||
        next.status !== 'settled'
      )
        throw Error('Unexpected order. Refresh this receipt.')
      if (
        !sign &&
        (units(next.refund?.amount || '0') !== request ||
          next.refund?.preparedRevision !== view.revision ||
          next.shares.length !== view.shares.length ||
          next.shares.some(
            (s: View['shares'][number], i: number) =>
              s.address !== view.shares[i].address ||
              s.amount !== view.shares[i].amount ||
              s.refunded !== view.shares[i].refunded,
          ))
      )
        throw Error('Refund amount changed. Refresh and review this receipt.')
      accept(next)
      setAmount(null)
    } catch (e) {
      if (e instanceof CheckoutError && e.status === 401) unlock()
      else
        setError(
          sent
            ? 'Checking the original refund. Do not send another payment. Refresh this receipt for the latest status.'
            : (e as Error).message,
        )
    } finally {
      inFlight.current = false
      setStage('')
      lock(false)
    }
  }
  return (
    <div className="refundPanel" aria-live="polite">
      <b>
        {pending
          ? 'Checking refund'
          : full
            ? 'Refunded in full'
            : ready
              ? 'Review refund'
              : refunded
                ? 'Partially refunded'
                : 'Refund this order'}
      </b>
      {!!refunded && (
        <p>
          {money(view.refunded!)} USDC refunded to the group.
          {!!units(personal || '0') && (
            <> Your wallet received {money(personal!)} USDC.</>
          )}
        </p>
      )}
      {admin && view.refundHistory?.length ? (
        <details>
          <summary>Verified refunds ({view.refundHistory.length})</summary>
          {view.refundHistory.map((item) => (
            <div key={item.hash} className="refundRow">
              <a
                className="violet"
                target="_blank"
                rel="noreferrer"
                href={explorerTxBase + item.hash}
              >
                {money(item.amount)} USDC · Ledger {item.ledger} ↗
              </a>
            </div>
          ))}
        </details>
      ) : (
        r?.status === 'settled' &&
        r.ledger && (
          <a
            className="violet"
            target="_blank"
            rel="noreferrer"
            href={explorerTxBase + r.hash}
          >
            Verify latest refund ↗
          </a>
        )
      )}
      {pending && (
        <p>
          Waiting for Stellar to confirm {money(r.amount)} USDC. This page
          updates automatically. Do not refund again.
        </p>
      )}
      {admin && !pending && !full && (
        <>
          {r?.status === 'failed' && (
            <p role="alert">
              Refund failed. No refund transfers settled. Check balances and
              USDC trustlines before retrying. A network fee may apply.
            </p>
          )}
          {r?.status === 'expired' && (
            <small>Previous request expired without payment.</small>
          )}
          {ready ? (
            <>
              <p>
                Send {money(r.amount)} test USDC from your seller wallet to the
                original payers. Check each address before signing.
              </p>
              {view.shares.map(
                (s, i) =>
                  units(r.amounts?.[i] || '0') > 0n && (
                    <div className="refundRow" key={s.address}>
                      <b>
                        {s.name} · {money(r.amounts![i])} USDC
                      </b>
                      <code>{s.address}</code>
                    </div>
                  ),
              )}
              <small>
                Network fee · {decimal(BigInt(r.fee))} XLM. To change the
                amount, leave unsigned until{' '}
                {new Date(r.maxTime * 1000).toLocaleTimeString()}.
              </small>
              <button
                type="button"
                className="primary"
                disabled={disabled || !canSign}
                onClick={() => run(true)}
              >
                {stage ||
                  (canSign
                    ? 'Approve refund · ' + money(r.amount) + ' USDC'
                    : 'Checking original refund…')}
              </button>
            </>
          ) : amount !== null ? (
            <>
              <label>
                Refund total in test USDC
                <input
                  value={amount}
                  placeholder="0.00"
                  inputMode="decimal"
                  maxLength={20}
                  onChange={(e) => {
                    setError('')
                    setAmount(e.target.value)
                  }}
                  disabled={disabled}
                />
              </label>
              <small>
                Up to {money(decimal(remaining))} USDC. Each wallet must be able
                to receive test USDC, even if it paid with another asset.
              </small>
              {preview ? (
                view.shares.map((s, i) => (
                  <small key={i}>
                    {s.name} · {money(preview[i])} USDC
                  </small>
                ))
              ) : (
                <small role="alert">
                  Enter a positive amount within the remaining balance, up to
                  seven decimal places.
                </small>
              )}
              <button
                type="button"
                className="primary"
                disabled={disabled || !valid}
                onClick={() => run(false)}
              >
                {stage ||
                  (error ? 'Recheck and review refund' : 'Review refund')}
              </button>
              <button
                type="button"
                className="text"
                disabled={disabled}
                onClick={() => {
                  setAmount(null)
                  setError('')
                }}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <small>
                Return up to {money(decimal(remaining))} USDC, split
                proportionally among the original wallets.
              </small>
              <button
                type="button"
                className="sub"
                disabled={disabled}
                onClick={() => setAmount(decimal(remaining))}
              >
                Start refund
              </button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </div>
  )
}
