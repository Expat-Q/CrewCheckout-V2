import { CombineAssets } from './combine-assets'
import type { Leg } from './core'
import { WalletAction, WalletCheck } from './wallet-check'
import { useState, useEffect, useCallback, useRef } from 'react'
import { ArrowRight, Check, RefreshCw, Wallet } from 'lucide-react'
import {
  type View,
  decimal,
  units,
  money,
  issuer,
  assetLabel,
  isMainnet,
  networkLabel,
  networkHeaders,
} from './core'

export function fee(view: View) {
  return decimal(BigInt(view.fee || view.shares.length * 300))
}
export type Selection = {
  asset: string
  assetIssuer?: string
  cap?: string
  legs?: Leg[]
  path?: Array<{
    asset_type: string
    asset_code?: string
    asset_issuer?: string
  }>
}
type WalletAsset = {
  code: string
  issuer?: string
  balance: string
  available: string
  direct: boolean
  estimate?: string
  maxUsdc?: string
  path?: Array<{
    asset_type: string
    asset_code?: string
    asset_issuer?: string
  }>
}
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
  // This quote is only used in the fictional walkthrough. Testnet users
  // must request an actual quote and enter their own limit.
  const sample = demo && view.me === 1
  const choiceKey =
    !demo && view.id
      ? 'crew-pay-choice-' + view.id + '-' + (view.attempt || 1) + '-' + view.me
      : ''
  const restored = (() => {
    if (!choiceKey) return null
    try {
      const saved = JSON.parse(sessionStorage.getItem(choiceKey) || 'null')
      if (saved && typeof saved.asset === 'string' && saved.asset)
        return saved as {
          asset: string
          assetIssuer?: string
          cap?: string
        }
    } catch {}
    return null
  })()
  const cost = (units(mine.amount) + 1n) / 2n
  const [asset, choose] = useState<string>(
    restored?.asset ?? (sample ? 'XLM' : 'USDC'),
  )
  const [assetIssuer, setAssetIssuer] = useState<string | undefined>(
    restored?.assetIssuer,
  )
  const [routePath, setRoutePath] = useState<Selection['path']>([])
  const [refundCheck, setRefundCheck] = useState('')
  const [reloadAssets, refreshAssets] = useState(0)
  const [walletAssets, setWalletAssets] = useState<WalletAsset[]>([])
  const [combined, setCombined] = useState(false)
  const [estimate, rate] = useState(sample ? decimal(cost) : '')
  const [cap, max] = useState(
    restored?.asset &&
      restored.asset !== 'USDC' &&
      typeof restored.cap === 'string'
      ? restored.cap
      : sample
        ? decimal(cost + (cost + 2n) / 3n)
        : '',
  )
  const customCap = useRef(
    !!(
      restored?.asset &&
      restored.asset !== 'USDC' &&
      typeof restored.cap === 'string' &&
      restored.cap.length > 0
    ),
  )
  const [until, expires] = useState(sample ? now + 60 : 0)
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const [funds, report] = useState('Checking wallet…')
  const [consent, agree] = useState('')
  const consentFor = [view.id, view.attempt, addr, view.shares.length].join('/')
  const locked = !!(mine.expected && mine.expected !== addr)
  const walletNeeded = !demo && (!addr || locked)
  const feePayer = view.me === 0
  const converted = asset !== 'USDC'
  const xlm = asset === 'XLM'
  const quoted = units(estimate) > 0n
  const delta = units(cap) - units(estimate)
  const invalid = converted && (!quoted || delta < 0n || now >= until)
  const buffer = feePayer && xlm ? BigInt(view.shares.length * 300) : 0n
  useEffect(() => {
    if (!choiceKey) return
    try {
      sessionStorage.setItem(
        choiceKey,
        JSON.stringify({ asset, assetIssuer, cap }),
      )
    } catch {}
  }, [choiceKey, asset, assetIssuer, cap])
  // Automatically discover any payable Stellar tokens held in the connected wallet.
  useEffect(() => {
    setRefundCheck('')
    if (demo || !addr || locked) {
      setWalletAssets([])
      setCombined(false)
      return
    }
    setWalletAssets([])
    const ctrl = new AbortController()
    fetch(
      '/api/wallet-assets?address=' +
        encodeURIComponent(addr) +
        '&amount=' +
        encodeURIComponent(mine.amount),
      { headers: networkHeaders(), signal: ctrl.signal },
    )
      .then((r) => (r.ok ? r.json() : { assets: [] }))
      .then((d) => {
        if (!ctrl.signal.aborted && Array.isArray(d.assets)) {
          setWalletAssets(d.assets)
          setRefundCheck(d.refundReadiness || '')
        }
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [demo, addr, locked, mine.amount, reloadAssets])
  const quote = useCallback(async () => {
    warn('')
    setBusy(true)
    rate('')
    try {
      let nextCost = ''
      let nextPath: Selection['path'] = []
      if (demo) nextCost = decimal((units(mine.amount) + 1n) / 2n)
      else {
        const params = new URLSearchParams({
          amount: mine.amount,
          asset,
          ...(assetIssuer ? { issuer: assetIssuer } : {}),
        })
        const r = await fetch('/api/quote?' + params.toString(), {
          headers: networkHeaders(),
          signal: AbortSignal.timeout(15000),
        })
        const d = await r.json()
        if (!r.ok || !units(d.amount)) throw Error(d.error || 'No valid quote.')
        nextCost = d.amount
        nextPath = Array.isArray(d.path) ? d.path : []
      }
      rate(nextCost)
      setRoutePath(nextPath)
      expires(Math.floor(Date.now() / 1000) + 60)
      if (!customCap.current) {
        const p = units(nextCost)
        const buffered = decimal(p + (p * 2n) / 100n + (p < 50n ? 1n : 0n))
        customCap.current = true
        max((prev) =>
          units(prev) >= p ? prev : units(buffered) > p ? buffered : nextCost,
        )
      }
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy(false)
    }
  }, [demo, mine.amount, asset, assetIssuer])
  useEffect(() => {
    if (!combined && converted && !quoted && !busy && !error) void quote()
  }, [combined, converted, quoted, busy, error, quote])
  const personal = view.kind === 'personal' || view.kind === 'collection'
  const holdings = walletAssets.filter((h) => units(h.available) > 0n)
  const canCombine =
    !demo && !isMainnet && !walletNeeded && holdings.length >= 2
  const extraTokens = walletAssets.filter(
    (a) => a.code !== 'USDC' && a.code !== 'XLM' && !!a.estimate,
  )
  const currencyChoices: Array<{ code: string; issuer?: string }> = [
    { code: 'USDC' },
    { code: 'XLM' },
    ...extraTokens.map((a) => ({ code: a.code, issuer: a.issuer })),
  ]
  if (personal && addr === view.merchant)
    return (
      <div className="box" role="alert">
        The receiving wallet cannot pay a share. Send this link to the person
        named above or switch to a different wallet.
      </div>
    )
  return (
    <>
      {!demo && !isMainnet && !personal && (
        <div className="fine" role="status">
          Refunds go to your original wallet in test USDC, even if you pay with
          another asset.
          {refundCheck === 'memo' &&
            ' Your wallet requires a memo, so automatic group refunds are unavailable. Contact the seller before paying.'}
          {refundCheck === 'limit' &&
            ' Increase your USDC receiving limit to allow a full refund.'}
          {refundCheck === 'trustline' && ' Enable USDC to receive a refund.'}
          {addr &&
            !walletNeeded &&
            refundCheck === 'trustline' &&
            (combined || converted) && (
              <details>
                <summary>Enable USDC for refunds</summary>
                <WalletAction
                  key={addr}
                  address={addr}
                  fund={false}
                  refresh={() => refreshAssets((n) => n + 1)}
                />
              </details>
            )}
          {refundCheck && refundCheck !== 'ready' && (
            <button
              type="button"
              className="text"
              disabled={disabled || busy}
              onClick={() => refreshAssets((n) => n + 1)}
            >
              Recheck refund eligibility
            </button>
          )}
        </div>
      )}
      {!demo && view.shares.length > 1 && (
        <details className="wrongShare">
          <summary>This isn’t my share</summary>
          <p>
            Stop here. Ask the person who invited you to check the order
            reference {view.reference} and replace the link. Never forward it or
            sign for someone else.
          </p>
          <small>
            {mine.expected
              ? 'Only the assigned wallet can claim this share.'
              : 'Names are labels. The first wallet to prove control claims this share.'}{' '}
            Verify the organizer privately.
          </small>
        </details>
      )}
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
      <div
        className="options large paymentCurrency"
        role="group"
        aria-label="Choose your payment currency"
      >
        {currencyChoices.map((c) => {
          const selected =
            asset === c.code && (assetIssuer || '') === (c.issuer || '')
          return (
            <button
              key={c.code + ':' + (c.issuer || '')}
              disabled={busy || disabled}
              aria-pressed={selected && !combined}
              onClick={() => {
                setCombined(false)
                if (!selected) {
                  customCap.current = false
                  rate('')
                  max('')
                  setRoutePath([])
                  expires(0)
                }
                choose(c.code)
                setAssetIssuer(c.issuer)
                warn('')
              }}
            >
              {selected && !combined && <Check />}Pay in {c.code}
              {c.issuer &&
                currencyChoices.some(
                  (other) => other.code === c.code && other.issuer !== c.issuer,
                ) &&
                ' · ' + c.issuer.slice(0, 5) + '…' + c.issuer.slice(-5)}
            </button>
          )
        })}
        {canCombine && (
          <button
            aria-pressed={combined}
            disabled={busy || disabled}
            onClick={() => setCombined(true)}
          >
            Combine assets
          </button>
        )}
      </div>
      {!demo && (
        <div className="approvalGuide">
          <b>Two wallet approvals</b>
          <ol>
            <li>Sign a message to join. No funds move or get reserved.</li>
            <li>
              Review and sign the payment
              {view.shares.length > 1
                ? ' when everyone is ready. You’ll have up to five minutes'
                : ''}
              .
            </li>
          </ol>
        </div>
      )}
      {combined && canCombine ? (
        <CombineAssets
          key={JSON.stringify([addr, holdings, mine.amount, consentFor])}
          holdings={holdings}
          amount={mine.amount}
          fee={feePayer ? BigInt(view.shares.length * 300) : 0n}
          now={now}
          disabled={disabled}
          join={(legs) => submit({ asset: 'MULTI', legs })}
        />
      ) : (
        <>
          {converted ? (
            <div className="box">
              <p>
                {view.seller} receives {money(mine.amount)} USDC from your
                share. If the {asset} cost exceeds your limit, nobody pays their
                share.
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
                    {demo ? 'Fictional estimate' : 'Estimate'} · {estimate}{' '}
                    {asset}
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
                  <div
                    className="marginChoices"
                    role="group"
                    aria-label="Margin above XLM estimate"
                  >
                    {[0, 2, 5].map((percent) => {
                      const price = units(estimate)
                      const limit = decimal(
                        price + (price * BigInt(percent)) / 100n,
                      )
                      return (
                        <button
                          key={percent}
                          className="sub"
                          disabled={
                            disabled ||
                            until <= now ||
                            !units(limit) ||
                            (percent > 0 && units(limit) === price)
                          }
                          aria-pressed={
                            units(cap) === units(limit) &&
                            (percent === 0 || units(limit) > price)
                          }
                          onClick={() => {
                            customCap.current = true
                            max(limit)
                          }}
                        >
                          {percent === 0 ? 'Exact' : '+' + percent + '%'}
                        </button>
                      )
                    })}
                  </div>
                  <small>
                    Choose a margin or enter a custom maximum. A refresh never
                    raises your limit.
                  </small>
                  <label>
                    Maximum spend in {asset}
                    <input
                      inputMode="decimal"
                      disabled={disabled}
                      aria-invalid={!!cap && delta < 0n}
                      value={cap}
                      onChange={(e) => {
                        customCap.current = true
                        max(e.target.value)
                      }}
                      placeholder="Your limit"
                    />
                  </label>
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
                            ' ' +
                            asset +
                            '. Choose a new limit or switch to USDC.'
                          : 'Enter a positive amount with up to seven decimal places.'
                        : delta === 0n
                          ? 'No margin for price changes. A higher quote could stop the group.'
                          : 'Margin above estimate · ' +
                            decimal(delta) +
                            ' ' +
                            asset}
                    </small>
                  )}
                  {!invalid && (
                    <div role="status" className="limitReview">
                      <b>
                        Review your maximum · {decimal(units(cap) + buffer)}{' '}
                        {asset}
                      </b>
                      <p>
                        {feePayer
                          ? cap +
                            ' ' +
                            asset +
                            ' plus ' +
                            fee(view) +
                            ' XLM network fee. '
                          : 'No fee for you. '}
                        {view.seller} receives {money(mine.amount)} USDC if the
                        payment succeeds.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <p>
              Send {money(mine.amount)} {assetLabel} directly to {view.seller}.
            </p>
          )}
          {!demo && (
            <WalletCheck
              personal={personal}
              report={report}
              address={addr}
              asset={asset}
              assetIssuer={assetIssuer}
              amount={mine.amount}
              cap={cap}
              index={view.me}
              count={view.shares.length}
              merchant={view.merchant}
            />
          )}
          <div className="paymentActions">
            <details className="assetInfo">
              <summary>
                {isMainnet
                  ? 'Asset and network fee details'
                  : 'Test asset and network fee details'}
              </summary>
              <p>
                The issuer identifies the exact {assetLabel} asset. A trustline
                allows a wallet to hold it.
              </p>
              <code>{issuer}</code>
              <p>
                Stellar measures fees in stroops. This order’s maximum fee is{' '}
                {view.fee || view.shares.length * 300} stroops ({fee(view)}{' '}
                XLM). Only {view.shares[0].name} pays it.
              </p>
            </details>
            {feePayer && (
              <p className="feeNote">
                You also cover up to {fee(view)} XLM network fee. A failed
                transaction can still cost this fee. Avoid other payments from
                this wallet until the outcome is known.
              </p>
            )}
            {!walletNeeded && !demo && (
              <div className="box">
                <b>Joining as {mine.name}</b>
                <code>{addr}</code>
                <p>
                  Check this wallet. Signers see all payment details. Wallet
                  addresses and amounts are public on {networkLabel} after
                  submission.
                </p>
              </div>
            )}
            {demo && (
              <p>
                Practice only. Joining reserves no funds. Review and sign next.
              </p>
            )}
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
                {view.shares[0].name} covers up to {fee(view)} XLM network fee.
              </small>
            )}
            <div className="payBar">
              <small className="payTo">
                {mine.name} → {view.seller} · Recipient gets{' '}
                {money(mine.amount)} USDC
              </small>
              <small>
                {converted && units(cap) > 0n
                  ? 'Debited from your wallet: up to ' +
                    decimal(units(cap) + buffer) +
                    ' ' +
                    asset +
                    (feePayer ? ' (incl. fee)' : ' · No fee for you')
                  : 'Debited from your wallet: ' +
                    money(mine.amount) +
                    ' ' +
                    (converted ? 'USDC equiv. in ' + asset : 'USDC') +
                    ' · ' +
                    (feePayer
                      ? 'Plus up to ' + fee(view) + ' XLM fee'
                      : 'No fee for you')}
              </small>
              {!demo && !walletNeeded && !invalid && funds && (
                <small className="checkIssue">
                  {funds === 'Checking wallet…'
                    ? funds
                    : 'Resolve the wallet check above to continue.'}
                </small>
              )}
              {converted && !walletNeeded && invalid && (
                <small>
                  {!quoted
                    ? 'Get a quote before joining.'
                    : until <= now
                      ? 'Refresh your quote.'
                      : 'Set a limit of at least ' +
                        estimate +
                        ' ' +
                        asset +
                        '.'}
                </small>
              )}
              <button
                className="primary"
                disabled={
                  disabled ||
                  busy ||
                  (!walletNeeded &&
                    (invalid ||
                      (!demo && !!funds) ||
                      (feePayer && !demo && consent !== consentFor)))
                }
                onClick={() =>
                  walletNeeded
                    ? connect()
                    : submit({
                        asset,
                        ...(assetIssuer ? { assetIssuer } : {}),
                        cap: converted ? cap : mine.amount,
                        ...(converted && routePath?.length
                          ? { path: routePath }
                          : {}),
                      })
                }
              >
                {demo
                  ? 'Simulate joining in ' + asset + ' as ' + mine.name
                  : !addr
                    ? 'Connect wallet to pay in ' + asset
                    : locked
                      ? 'Reconnect assigned wallet'
                      : 'Join · Pay in ' + asset}
                {demo ? <ArrowRight /> : <Wallet />}
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}
