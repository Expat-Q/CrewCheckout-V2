import { useState } from 'react'
import { ArrowRight, Check, RefreshCw, Wallet } from 'lucide-react'
import { type View, decimal, units, money, issuer } from './core'

export function fee(view: View) {
  return decimal(BigInt(view.shares.length * 100))
}
export type Selection = { asset: 'USDC' | 'XLM'; cap: string }
export function Payment({
  view,
  demo,
  addr,
  connect,
  disabled,
  submit,
  now,
}: {
  view: View
  demo: boolean
  addr: string
  connect: () => Promise<string | undefined>
  disabled: boolean
  submit: (s: Selection) => void
  now: number
}) {
  const mine = view.shares[view.me]
  const [asset, choose] = useState<Selection['asset']>(() =>
    demo && location.hash === '#buyer' && view.me === 1 ? 'XLM' : 'USDC',
  )
  const [estimate, rate] = useState('')
  const [cap, max] = useState('')
  const [until, expires] = useState(0)
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const [consent, agree] = useState('')
  const consentFor = [view.id, view.attempt, addr, view.shares.length].join('/')
  const locked = !!(mine.expected && mine.expected !== addr)
  const walletNeeded = !demo && (!addr || locked)
  const feePayer = view.me === 0
  const xlm = asset === 'XLM'
  const quoted = units(estimate) > 0n
  const delta = units(cap) - units(estimate)
  const invalid = xlm && (!quoted || delta < 0n || now >= until)
  const buffer = feePayer ? BigInt(view.shares.length * 100) : 0n
  async function quote() {
    warn('')
    setBusy(true)
    rate('')
    try {
      let cost = ''
      if (demo) cost = decimal((units(mine.amount) + 1n) / 2n)
      else {
        const r = await fetch(
          '/api/quote?amount=' + encodeURIComponent(mine.amount),
          { signal: AbortSignal.timeout(15000) },
        )
        const d = await r.json()
        if (!r.ok || !units(d.amount)) throw Error(d.error || 'No valid quote.')
        cost = d.amount
      }
      rate(cost)
      expires(now + 60)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {mine.expected && (
        <div className="box">
          <b>Assigned wallet</b>
          <code>{mine.expected}</code>
          {!demo && addr && locked && (
            <span role="alert">
              Switch to the assigned wallet in Varial and reconnect.
            </span>
          )}
        </div>
      )}
      <div className="options large">
        {(['USDC', 'XLM'] as const).map((a) => (
          <button
            key={a}
            disabled={busy || disabled}
            aria-pressed={asset === a}
            onClick={() => {
              choose(a)
              warn('')
            }}
          >
            {a === asset && <Check />}Pay in {a}
          </button>
        ))}
      </div>
      {xlm ? (
        <div className="box">
          <p>
            The seller still receives {money(mine.amount)} USDC from your share.
            Choose the most XLM you’ll spend to cover it. If the price rises
            above your limit, the group payment cannot go through.
          </p>
          <button
            className="text violet"
            disabled={disabled || busy}
            onClick={quote}
          >
            <RefreshCw />
            {busy
              ? 'Getting price…'
              : quoted
                ? 'Refresh quote'
                : demo
                  ? 'Get sample quote'
                  : 'Get live quote'}
          </button>
          {error && <div role="alert">{error}</div>}
          {quoted && (
            <>
              <b>
                {demo ? 'Fictional estimate' : 'Estimate'} · {estimate} XLM
              </b>
              <small>
                {until <= now
                  ? 'Quote expired. Refresh before joining.'
                  : 'Quoted ' +
                    (now + 60 - until) +
                    's ago · refresh in ' +
                    (until - now) +
                    's. Your limit stays unchanged.'}
              </small>
              <label>
                Maximum spend in XLM
                <input
                  inputMode="decimal"
                  disabled={disabled}
                  aria-invalid={!!cap && delta < 0n}
                  value={cap}
                  onChange={(e) => max(e.target.value)}
                  placeholder="Your limit"
                />
              </label>
              <button
                className="text violet"
                disabled={disabled}
                onClick={() => max(estimate)}
              >
                Use {estimate} XLM as my limit
              </button>
              {demo && (
                <button
                  className="text violet"
                  disabled={disabled || busy}
                  onClick={() => {
                    if (!cap) max(estimate)
                    rate(
                      decimal(
                        (units(cap) > units(estimate)
                          ? units(cap)
                          : units(estimate)) + 1000000n,
                      ),
                    )
                    expires(now + 60)
                  }}
                >
                  Simulate a price above my limit
                </button>
              )}
              {cap && (
                <small className={delta < 0n ? 'warn' : ''}>
                  {delta < 0n
                    ? units(cap) > 0n
                      ? 'Short by ' +
                        decimal(-delta) +
                        ' XLM. Choose a new limit or switch to USDC.'
                      : 'Enter a positive amount with up to seven decimal places.'
                    : delta === 0n
                      ? 'No margin for price changes. A higher quote could stop the group.'
                      : 'Margin above estimate · ' + decimal(delta) + ' XLM'}
                </small>
              )}
              {feePayer && units(cap) > 0n && (
                <b>
                  Maximum with network fee · {decimal(units(cap) + buffer)} XLM
                </b>
              )}
            </>
          )}
        </div>
      ) : (
        <p>
          Your share sends {money(mine.amount)} test USDC to the seller. Your
          wallet needs that balance and permission to hold test USDC.
        </p>
      )}
      <details className="assetInfo">
        <summary>Test asset and network fee details</summary>
        <p>
          The issuer identifies the exact test USDC asset. A trustline allows a
          wallet to hold it.
        </p>
        <code>{issuer}</code>
        <p>
          Stellar measures fees in stroops. This group’s fee is{' '}
          {view.shares.length * 100} stroops ({fee(view)} XLM). Only{' '}
          {view.shares[0].name} pays it.
        </p>
      </details>
      {feePayer && (
        <p className="feeNote">
          You also cover the group’s {fee(view)} XLM network fee. A failed
          transaction can still cost this fee. Avoid other payments from this
          wallet until the outcome is known.
        </p>
      )}
      {!walletNeeded && !demo && (
        <div className="box">
          <b>Joining as {mine.name}</b>
          <code>{addr}</code>
          <p>
            Check this wallet. Signers see all payment details. Wallet addresses
            and amounts are public on the test network after submission.
          </p>
        </div>
      )}
      <p>
        {demo
          ? 'Practice only. '
          : 'Varial will ask you to sign a message proving wallet control. '}
        Joining reserves no funds. Return to this link when the leader starts
        signing. You’ll have up to five minutes.
      </p>
      {feePayer && !walletNeeded && !demo && (
        <label className="feeConsent">
          <input
            type="checkbox"
            disabled={disabled}
            checked={consent === consentFor}
            onChange={(e) => agree(e.target.checked ? consentFor : '')}
          />{' '}
          I agree to pay the network fee
        </label>
      )}
      {!feePayer && (
        <small>
          {view.shares[0].name} covers the {fee(view)} XLM network fee.
        </small>
      )}
      <div className="payBar">
        <small>
          {xlm && units(cap) > 0n
            ? 'At most ' +
              decimal(units(cap) + buffer) +
              ' XLM' +
              (feePayer ? ' including fee' : ' · No fee for you')
            : money(mine.amount) +
              ' USDC' +
              (xlm ? ' to seller' : '') +
              ' · ' +
              (feePayer ? 'Plus ' + fee(view) + ' XLM fee' : 'No fee for you')}
        </small>
        {xlm && !walletNeeded && invalid && (
          <small>
            {!quoted
              ? 'Get a quote before joining.'
              : until <= now
                ? 'Refresh your quote.'
                : 'Set a limit of at least ' + estimate + ' XLM.'}
          </small>
        )}
        <button
          className="primary"
          disabled={
            disabled ||
            busy ||
            (!walletNeeded &&
              (invalid || (feePayer && !demo && consent !== consentFor)))
          }
          onClick={() =>
            walletNeeded
              ? connect()
              : submit({ asset, cap: xlm ? cap : mine.amount })
          }
        >
          {demo
            ? 'Simulate joining as ' + mine.name
            : !addr
              ? 'Connect wallet to join'
              : locked
                ? 'Reconnect assigned wallet'
                : 'Join checkout'}
          {demo ? <ArrowRight /> : <Wallet />}
        </button>
      </div>
    </>
  )
}
