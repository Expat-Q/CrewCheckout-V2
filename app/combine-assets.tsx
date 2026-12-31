import { useState } from 'react'
import { planCombination, QuoteUnavailable, type Holding } from './combination'
import { decimal, units, networkHeaders, type Leg } from './core'

const BUFFERS = [
  [0, 'Exact'],
  [200, '+2%'],
  [500, '+5%'],
] as const

export function CombineAssets({
  holdings,
  amount,
  fee,
  now,
  disabled,
  join,
}: {
  holdings: Holding[]
  amount: string
  fee: bigint
  now: number
  disabled: boolean
  join: (legs: Leg[]) => void
}) {
  const [selected, setSelected] = useState([0, 1])
  const [slippageBps, setSlippageBps] = useState(200)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [plan, setPlan] = useState<{ legs: Leg[]; until: number }>()
  const [consent, agree] = useState(false)
  async function calculate(bps = slippageBps) {
    setBusy(true)
    setError('')
    setPlan(undefined)
    agree(false)
    try {
      const deadline = AbortSignal.timeout(24000)
      const legs = await planCombination(
        units(amount),
        holdings.filter((_, i) => selected.includes(i)),
        fee,
        async (h, part) => {
          const search = new URLSearchParams({
            asset: h.code,
            amount: part,
            ...(h.issuer ? { issuer: h.issuer } : {}),
          })
          const r = await fetch('/api/quote?' + search, {
            headers: networkHeaders(),
            signal: deadline,
          }).catch(() => {
            throw new QuoteUnavailable(
              'Quotes are temporarily unavailable. Try again shortly.',
            )
          })
          const data = await r.json().catch(() => null)
          if (!data || (!r.ok && r.status !== 422))
            throw new QuoteUnavailable(
              data?.error ||
                'Quotes are temporarily unavailable. Try again shortly.',
            )
          if (!r.ok) throw Error(data.error || 'No conversion available.')
          return data
        },
        units,
        decimal,
        bps,
      )
      setPlan({ legs, until: now + 60 })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="box">
      <b>Choose two or three assets</b>
      <p>
        We use available USDC first and quote the rest. Your XLM reserve stays
        in your wallet.
      </p>
      {holdings.map((h, i) => (
        <div key={h.code + h.issuer}>
          <label className="feeConsent">
            <input
              type="checkbox"
              checked={selected.includes(i)}
              disabled={
                busy ||
                disabled ||
                (!selected.includes(i) && selected.length >= 3)
              }
              onChange={(e) => {
                setSelected(
                  e.target.checked
                    ? [...selected, i]
                    : selected.filter((n) => n !== i),
                )
                setPlan(undefined)
                setError('')
              }}
            />
            {h.code} · {h.available} available
          </label>
          {h.issuer && <code>{h.issuer}</code>}
        </div>
      ))}
      <div className="options" role="group" aria-label="Price change buffer">
        {BUFFERS.map(([bps, label]) => (
          <button
            key={bps}
            type="button"
            aria-pressed={slippageBps === bps}
            className={slippageBps === bps ? 'on' : ''}
            disabled={busy || disabled}
            onClick={() => {
              setSlippageBps(bps)
              setPlan(undefined)
              setError('')
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!plan || now >= plan.until ? (
        <button
          className="primary"
          disabled={busy || disabled || selected.length < 2}
          onClick={() => calculate()}
        >
          {busy
            ? 'Finding a route…'
            : plan
              ? 'Refresh expired quote'
              : 'Calculate combination'}
        </button>
      ) : (
        <>
          <p>
            <b>Review your maximum spend</b>
          </p>
          {plan.legs.map((l) => (
            <p key={l.asset + l.assetIssuer}>
              {l.asset === 'USDC'
                ? `${l.amount} USDC (direct)`
                : `Up to ${l.cap ?? l.amount} ${l.asset} → ${l.amount} USDC`}
              {l.assetIssuer && <code>{l.assetIssuer}</code>}
            </p>
          ))}
          <b>Recipient receives {amount} USDC</b>
          <p>
            Quote expires in {Math.max(0, plan.until - now)}s.{' '}
            {fee === 0n ? 'No network fee for you. ' : ''}
            Join now, then sign one transaction when everyone is ready.
          </p>
          <button
            type="button"
            className="text"
            disabled={busy || disabled}
            onClick={() => calculate()}
          >
            Refresh quote
          </button>
          {fee > 0n && (
            <label className="feeConsent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              I agree to pay the network fee of up to {decimal(fee)} XLM, even
              if the transaction fails.
            </label>
          )}
          <div className="payBar">
            <button
              className="primary"
              disabled={disabled || (fee > 0n && !consent)}
              onClick={() => join(plan.legs)}
            >
              Join with combined assets
            </button>
          </div>
        </>
      )}
    </div>
  )
}
