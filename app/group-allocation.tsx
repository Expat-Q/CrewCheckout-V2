import { useState, useRef, useEffect } from 'react'
import { ArrowRight, Plus, X } from 'lucide-react'
import { decimal, divide, money, units, type View, type Share } from './core'
import { Avatar } from './ui'

type Row = {
  id: number
  name: string
  amount: string
  expected: string
  restricted?: boolean
}
type Draft = { until: number; rows: Row[]; fee: number; custom: boolean }
function readSplit(key: string): Draft | undefined {
  try {
    const d = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (
      d &&
      d.until > Date.now() &&
      Array.isArray(d.rows) &&
      d.rows.length >= 2 &&
      d.rows.length <= 5 &&
      d.rows.every(
        (r: Row) => typeof r.name === 'string' && typeof r.amount === 'string',
      ) &&
      d.rows[d.fee]
    ) {
      return {
        until: d.until,
        fee: d.fee,
        custom: !!d.custom,
        rows: d.rows.map((r: Row, id: number) => ({
          id,
          name: r.name,
          amount: r.amount,
          expected: '',
          restricted: !!r.restricted,
        })),
      }
    }
    sessionStorage.removeItem(key)
  } catch {}
}
const labels = ['Ada', 'Tobi', 'Amara', 'Zainab', 'Jay']
export function Allocation({
  view,
  demo,
  disabled,
  submit,
}: {
  view: View
  demo: boolean
  disabled: boolean
  submit: (shares: Share[]) => void
}) {
  const correcting = view.status === 'open'
  const key =
    !demo && !correcting ? 'crew-split-v1-' + view.id + '-' + view.attempt : ''
  const [saved, save] = useState(() => (key ? readSplit(key) : undefined))
  const [restored, notice] = useState(false)
  const [rows, set] = useState<Row[]>(() => {
    const sample = (demo || correcting) && view.shares.length >= 2
    const total = units(view.total)
    const pair = demo && !sample && total === 100000000n
    return (
      sample
        ? view.shares.map((s) => s.amount)
        : pair
          ? ['4', '6']
          : divide(view.total, 2)
    ).map((amount, id) => ({
      id,
      amount,
      name: demo || correcting ? view.shares[id]?.name || labels[id] : '',
      expected: correcting ? view.shares[id]?.expected || '' : '',
    }))
  })
  const next = useRef(rows.length)
  const [fee, setFee] = useState(rows[0].id)
  const [custom, toggle] = useState(
    correcting ||
      (demo && units(view.total) === 100000000n && rows.length === 2),
  )
  const touched = useRef(false)
  const hasCustom = useRef(custom)
  const [undo, setUndo] = useState<{ rows: Row[]; fee: number }>()
  const [invalidWallet, reject] = useState('')
  const [checking, check] = useState(false)
  const [issue, report] = useState('')
  function clear() {
    save(undefined)
    if (key)
      try {
        sessionStorage.removeItem(key)
      } catch {}
  }
  useEffect(() => {
    if (!key || !touched.current) return
    const until =
      Date.now() +
      Math.min(
        3600,
        Math.max(0, view.expires - (view.serverTime || Date.now() / 1000)),
      ) *
        1000
    const data = {
      until,
      rows: rows.map(({ name, amount, restricted, expected }) => ({
        name,
        amount,
        restricted: restricted || !!expected.trim(),
      })),
      fee: rows.findIndex((r) => r.id === fee),
      custom,
    }
    try {
      sessionStorage.setItem(key, JSON.stringify(data))
    } catch {}
    save(undefined)
  }, [key, rows, fee, custom])
  const [attempted, attempt] = useState(false)
  const [showWallet, wallets] = useState(false)
  const equal = divide(view.total, rows.length)
  const shares = rows.map((r, i) => ({
    name: r.name.trim(),
    amount: custom ? r.amount : equal[i],
    ...(r.expected.trim() ? { expected: r.expected.trim() } : {}),
  }))
  const diff =
    units(view.total) - shares.reduce((sum, s) => sum + units(s.amount), 0n)
  const normalize = (s: string) =>
    s.normalize('NFKC').replace(/\s+/gu, ' ').toLowerCase()
  const names = shares.map((s) => normalize(s.name))
  const invalid = shares.map((s, i) => {
    if (/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s.name))
      return ['name', 'Remove hidden formatting characters.']
    if (!s.name) return ['name', 'Enter a name.']
    if (names.indexOf(names[i]) !== i) return ['name', 'Use a different name.']
    if (!units(s.amount))
      return [
        'amount',
        'Use a positive amount with up to seven decimal places.',
      ]
    if (rows[i].restricted && !s.expected)
      return [
        'expected',
        'Re-enter this wallet address or remove the restriction.',
      ]
    if (s.expected && invalidWallet === s.expected)
      return ['expected', 'Check this address. Its checksum is invalid.']
    if (s.expected && !/^G[A-Z2-7]{55}$/.test(s.expected))
      return ['expected', 'Use a 56-character public wallet address.']
    if (
      s.expected &&
      (s.expected === view.merchant ||
        shares.some((p, j) => i !== j && p.expected === s.expected))
    )
      return ['expected', 'Each payer and the seller need a different wallet.']
  })
  function edit(
    id: number,
    key: 'name' | 'amount' | 'expected',
    value: string,
  ) {
    touched.current = true
    setUndo(undefined)
    if (key === 'amount') hasCustom.current = true
    set(rows.map((r) => (r.id === id ? { ...r, [key]: value } : r)))
  }
  const amountIssue = shares.some((s) => !units(s.amount))
  const extra = equal.filter((x) => units(x) > units(equal.at(-1)!)).length
  function focus(i: number, key: string) {
    if (key === 'expected') wallets(true)
    requestAnimationFrame(() =>
      document.getElementById('allocation-' + key + i)?.focus(),
    )
  }
  async function commit() {
    attempt(true)
    const i = invalid.findIndex(Boolean)
    if (i >= 0) {
      focus(i, invalid[i]![0])
      return
    }
    if (diff !== 0n) {
      focus(0, 'amount')
      return
    }
    if (!demo && hasExpected) {
      check(true)
      report('')
      try {
        const { StrKey } = await import('@stellar/stellar-sdk/base')
        const bad = shares.findIndex(
          (s) => s.expected && !StrKey.isValidEd25519PublicKey(s.expected),
        )
        if (bad >= 0) {
          reject(shares[bad].expected!)
          focus(bad, 'expected')
          return
        }
      } catch {
        report('Could not check wallet addresses. Reconnect and try again.')
        return
      } finally {
        check(false)
      }
    }
    clear()
    submit(publicationOrder.map((i) => shares[i]))
  }
  const publicationOrder = [
    rows.findIndex((r) => r.id === fee),
    ...rows.flatMap((r, index) => (r.id === fee ? [] : [index])),
  ]
  const hasExpected = rows.some((r) => r.restricted || !!r.expected.trim())
  return (
    <div className="allocation">
      {saved && (
        <div className="splitRecovery">
          <b>Resume this split?</b>
          <p>
            Names and shares are saved in this tab for up to an hour. Enter
            wallet restrictions again.
          </p>
          <button
            className="text violet"
            onClick={() => {
              set(saved.rows)
              setFee(saved.fee)
              toggle(saved.custom)
              hasCustom.current = true
              next.current = saved.rows.length
              notice(true)
              wallets(true)
              save(undefined)
            }}
          >
            Restore split
          </button>
          <button className="text" onClick={clear}>
            Discard
          </button>
        </div>
      )}
      {restored && (
        <small role="status">
          Restored names and shares. Add wallet restrictions again before
          inviting.
        </small>
      )}
      <div className="spread">
        <h2>Split {money(view.total)} USDC</h2>
        <div className="options" role="group" aria-label="Split type">
          <button
            aria-pressed={!custom}
            onClick={() => {
              touched.current = true
              toggle(false)
            }}
          >
            Equal
          </button>
          <button
            aria-pressed={custom}
            onClick={() => {
              touched.current = true
              if (!hasCustom.current)
                set(rows.map((r, i) => ({ ...r, amount: equal[i] })))
              toggle(true)
            }}
          >
            Custom
          </button>
        </div>
      </div>
      <p>
        Include yourself if you’re paying. Each payer needs their own wallet and
        a personal invite. Use distinct names or aliases.
      </p>
      {!custom && extra > 0 && (
        <small>
          To make the total exact,{' '}
          {rows
            .slice(0, extra)
            .map((r, i) => r.name || 'Person ' + (i + 1))
            .join(', ')}{' '}
          {extra === 1 ? 'gets' : 'get'} an extra{' '}
          {decimal(units(equal[0]) - units(equal.at(-1)!))} USDC per share.
        </small>
      )}
      <div className="allocHead">
        <span>People</span>
        <span>Share in USDC</span>
      </div>
      {rows.map((r, i) => (
        <div key={r.id}>
          <div className="allocLine">
            <Avatar i={i} name={r.name || String(i + 1)} />
            <input
              aria-label={'Participant ' + (i + 1)}
              value={r.name}
              placeholder={'Name ' + (i + 1)}
              maxLength={40}
              id={'allocation-name' + i}
              aria-invalid={attempted && invalid[i]?.[0] === 'name'}
              aria-describedby={
                attempted && invalid[i]?.[0] === 'name'
                  ? 'splitIssue' + i
                  : undefined
              }
              onChange={(e) => edit(r.id, 'name', e.target.value)}
            />
            {custom ? (
              <input
                aria-label={'Share ' + (i + 1) + ' in USDC'}
                id={'allocation-amount' + i}
                aria-invalid={attempted && invalid[i]?.[0] === 'amount'}
                aria-describedby={
                  attempted && invalid[i]?.[0] === 'amount'
                    ? 'splitIssue' + i
                    : undefined
                }
                inputMode="decimal"
                value={r.amount}
                onChange={(e) => edit(r.id, 'amount', e.target.value)}
              />
            ) : (
              <strong>{money(equal[i])}</strong>
            )}
            <button
              aria-label={'Remove participant ' + (i + 1)}
              className="icon"
              disabled={rows.length === 2}
              onClick={() => {
                touched.current = true
                setUndo({ rows, fee })
                const rest = rows.filter((x) => x.id !== r.id)
                set(rest)
                if (fee === r.id) setFee(rest[0].id)
              }}
            >
              <X />
            </button>
          </div>
          {attempted && invalid[i] && invalid[i]![0] !== 'expected' && (
            <small id={'splitIssue' + i} className="issueProblem" role="alert">
              {invalid[i]![1]}
            </small>
          )}
        </div>
      ))}
      <div className="spread">
        <button
          disabled={
            rows.length >= 5 || units(view.total) <= BigInt(rows.length)
          }
          className="text violet"
          onClick={() => {
            touched.current = true
            setUndo({ rows, fee })
            set([
              ...rows,
              {
                id: next.current++,
                name: '',
                amount: diff > 0n ? decimal(diff) : '',
                expected: '',
              },
            ])
          }}
        >
          <Plus />
          {rows.length === 5 ? '5 people maximum' : 'Add participant'}
        </button>
        {custom && (
          <small role="status" className={diff ? 'warn' : ''}>
            {amountIssue
              ? 'Check amounts'
              : diff
                ? decimal(diff < 0n ? -diff : diff) +
                  (diff > 0n ? ' remaining' : ' over')
                : 'Total matches'}
          </small>
        )}
      </div>
      {undo && (
        <div className="splitRecovery">
          Group size changed. Check your shares and fee payer.{' '}
          <button
            className="text violet"
            onClick={() => {
              set(undo.rows)
              setFee(undo.fee)
              setUndo(undefined)
            }}
          >
            Undo
          </button>
        </div>
      )}
      {custom && (amountIssue || diff !== 0n) && (
        <div className="spread">
          <small className="issueProblem" role="status">
            {amountIssue
              ? 'Every share needs a positive amount.'
              : 'Shares must add up to ' + money(view.total) + ' USDC.'}
          </small>
          <button
            className="text violet"
            onClick={() => {
              touched.current = true
              setUndo(undefined)
              set(rows.map((r, i) => ({ ...r, amount: equal[i] })))
            }}
          >
            Recalculate equally
          </button>
        </div>
      )}
      <label>
        Network fee payer
        <select
          value={fee}
          onChange={(e) => {
            touched.current = true
            setFee(+e.target.value)
          }}
        >
          {rows.map((r, i) => (
            <option key={r.id} value={r.id}>
              {r.name.trim() || 'Person ' + (i + 1)}
            </option>
          ))}
        </select>
      </label>
      <small>
        {rows.find((r) => r.id === fee)?.name.trim() || 'The selected payer'}{' '}
        covers up to {decimal(BigInt(rows.length * 100))} XLM separately from
        any conversion limit. Ask for their agreement. They should avoid other
        transactions with this wallet while signing.
      </small>
      <details
        open={showWallet}
        onToggle={(e) => wallets(e.currentTarget.open)}
      >
        <summary>
          Restrict invites to known wallets{' '}
          {hasExpected ? '· active' : '(optional)'}
        </summary>
        <p>
          Use confirmed public addresses only. Otherwise anyone with the link
          can claim a share using a wallet they control.
        </p>
        {rows.map((r, i) => (
          <label key={r.id}>
            {r.name || 'Person ' + (i + 1)}
            <input
              id={'allocation-expected' + i}
              aria-invalid={attempted && invalid[i]?.[0] === 'expected'}
              aria-describedby={
                attempted && invalid[i]?.[0] === 'expected'
                  ? 'splitIssue' + i
                  : undefined
              }
              placeholder="Stellar public address G…"
              value={r.expected}
              autoComplete="off"
              spellCheck={false}
              maxLength={56}
              onChange={(e) => edit(r.id, 'expected', e.target.value)}
            />
            {r.restricted && !r.expected.trim() && (
              <button
                type="button"
                className="text violet"
                onClick={() => {
                  touched.current = true
                  set(
                    rows.map((row) =>
                      row.id === r.id ? { ...row, restricted: false } : row,
                    ),
                  )
                }}
              >
                Remove restriction
              </button>
            )}
            {attempted && invalid[i]?.[0] === 'expected' && (
              <small
                id={'splitIssue' + i}
                className="issueProblem"
                role="alert"
              >
                {invalid[i]![1]}
              </small>
            )}
          </label>
        ))}
      </details>
      <div className="splitReview">
        <b>Check the invitation order</b>
        <p>
          {view.seller} receives {money(view.total)} test USDC. Closes{' '}
          {new Date(view.expires * 1000).toLocaleString(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}{' '}
          local time.
        </p>
        <ol>
          {publicationOrder.map((i, index) => {
            const share = shares[i]
            return (
              <li key={rows[i].id}>
                <div>
                  <b>{share.name || 'Person ' + (i + 1)}</b>
                  <strong>
                    {units(share.amount)
                      ? money(share.amount) + ' USDC'
                      : 'Check amount'}
                  </strong>
                </div>
                <small>
                  {index === 0 ? 'Pays network fee · ' : ''}
                  {share.expected
                    ? 'Restricted wallet'
                    : rows[i].restricted
                      ? 'Wallet needed'
                      : 'Any eligible wallet'}
                </small>
                {share.expected && <code>{share.expected}</code>}
              </li>
            )
          })}
        </ol>
        <small>
          The fee payer appears first. Edit the fields above to make changes.
          You send the links manually.
        </small>
      </div>
      <p>
        {correcting
          ? 'Saving revokes all old links and clears every join. Send each person their new link.'
          : 'Share each link privately. Once everyone joins, start signing while everyone is available.'}
      </p>
      {issue && <small role="alert">{issue}</small>}
      <button
        className="primary"
        disabled={disabled || checking}
        onClick={commit}
      >
        {checking
          ? 'Checking addresses…'
          : correcting
            ? 'Reset all invites and save'
            : 'Create private invites'}{' '}
        <ArrowRight />
      </button>
    </div>
  )
}
