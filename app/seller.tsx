import './seller-phase.css'
import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Wallet,
  ShieldCheck,
  Clock3,
  ChevronDown,
  Ticket,
  UsersRound,
} from 'lucide-react'
import { type Connect } from './checkout'
import { type View, money, units } from './core'
import { WalletCheck, checkFunds } from './wallet-check'
import { authorized } from './identity'
import { Coin, OrderPaper, Dialog } from './ui'

const intervals = [15, 30, 60, 120, 1440]
const names = ['15 minutes', '30 minutes', '1 hour', '2 hours', '24 hours']
const key = 'crew-unsent-v3'
const terms = [
  [
    'delivery',
    'Delivery promise',
    'Email confirmation within one hour of payment',
  ],
  ['support', 'Support contact', 'e.g. tickets@example.org or a phone number'],
  [
    'policy',
    'Hold, cancellation and refunds',
    'Full refund if we cancel the order.',
  ],
] as const
function today(offset = 0) {
  const local = new Date()
  local.setDate(local.getDate() + offset)
  return [
    local.getFullYear(),
    String(local.getMonth() + 1).padStart(2, '0'),
    String(local.getDate()).padStart(2, '0'),
  ].join('-')
}
export type Fields = {
  title: string
  reference: string
  seller: string
  total: string
  minutes: number
  eventDate?: string
  quantity?: string
  delivery?: string
  support?: string
  policy?: string
}
function initial(offline: boolean, auto: string, seed?: Fields): Fields {
  if (seed && offline) return seed
  // Never copy private checkout credentials, prior signatures or old order IDs.
  if (seed)
    return {
      seller: seed.seller,
      title: seed.title,
      total: seed.total,
      reference: auto,
      minutes: intervals.includes(seed.minutes) ? seed.minutes : 30,
      eventDate:
        seed.eventDate && seed.eventDate >= today() ? seed.eventDate : '',
      quantity: seed.quantity || '',
      delivery: seed.delivery || '',
      support: seed.support || '',
      policy: seed.policy || '',
    }
  return offline
    ? {
        seller: 'Courtyard Live',
        title: 'Courtyard Sessions',
        reference: 'CS-1042',
        eventDate: today(30),
        quantity: '2',
        delivery:
          'Collect both tickets at the box office with your paid reference.',
        support: 'tickets@example.org',
        policy:
          'Seats held until checkout closes. Full manual refund if the show is cancelled.',
        total: '10',
        minutes: 30,
      }
    : { seller: '', title: '', reference: auto, total: '', minutes: 30 }
}
function restore() {
  try {
    const record = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (
      record &&
      record.until > Date.now() &&
      typeof record.fields?.title === 'string'
    )
      return record.fields as Fields
    discard()
  } catch {}
}
function discard() {
  try {
    sessionStorage.removeItem(key)
  } catch {}
}
function requestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}
function ReviewTime({ minutes, time }: { minutes: number; time: string }) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [])
  const deadline = new Date(now + minutes * 60000)
  return (
    <small>
      Closes {time} after creation · around{' '}
      <time dateTime={deadline.toISOString()}>
        {deadline.toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZoneName: 'short',
        })}
      </time>{' '}
      if created now.
    </small>
  )
}
export default function Seller({
  offline,
  addr,
  connect,
  onIssue,
  onDemo,
  seed,
}: {
  offline: boolean
  addr: string
  connect: Connect
  onIssue: (data: { id: string; admin: string }) => void
  seed?: Fields
  onDemo: (view: View, fields: Fields) => void
}) {
  const [auto] = useState(() => 'CC-' + requestKey().slice(0, 12).toUpperCase())
  const [saved, resume] = useState(() =>
    offline || seed ? undefined : restore(),
  )
  const [data, set] = useState(() => initial(offline, auto, seed))
  // Auto-fill returning merchant's saved business name & default terms per wallet.
  useEffect(() => {
    if (offline || seed || !addr) return
    try {
      const savedProfile = JSON.parse(
        localStorage.getItem('crew-merchant-profile-v1:' + addr) || 'null',
      )
      if (!savedProfile || typeof savedProfile !== 'object') return
      set((prev) => ({
        ...prev,
        seller: prev.seller || savedProfile.seller || '',
        delivery: prev.delivery || savedProfile.delivery || '',
        support: prev.support || savedProfile.support || '',
        policy: prev.policy || savedProfile.policy || '',
      }))
    } catch {}
  }, [addr, offline, seed])
  // The same reference survives retries and restoring an unfinished draft.
  const reference = data.reference.trim() || auto
  useEffect(() => {
    if (offline) return
    function expire() {
      if (!restore()) resume(undefined)
      try {
        const template = JSON.parse(
          sessionStorage.getItem(defaultsKey) || 'null',
        )
        if (template && template.until <= Date.now()) {
          sessionStorage.removeItem(defaultsKey)
          reuse({})
        }
      } catch {}
    }
    const timer = window.setInterval(expire, 60000)
    document.addEventListener('visibilitychange', expire)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [offline])
  const [review, confirm] = useState(''),
    [error, err] = useState(''),
    [busy, wait] = useState(false)
  const [saveTerms, save] = useState(false)
  const defaultsKey = 'crew-defaults-v1'
  const [defaults, reuse] = useState<Partial<Fields>>(() => {
    if (!offline)
      try {
        const stored = JSON.parse(sessionStorage.getItem(defaultsKey) || 'null')
        if (
          stored?.until > Date.now() &&
          terms.every(
            ([name]) =>
              typeof stored[name] === 'string' && stored[name].length <= 120,
          )
        )
          return {
            delivery: stored.delivery,
            support: stored.support,
            policy: stored.policy,
          }
        sessionStorage.removeItem(defaultsKey)
      } catch {}
    return {}
  })
  const [request, remember] = useState(requestKey)
  const { title, total, minutes, seller } = data
  const [attempted, attempt] = useState(false)
  const {
    eventDate = '',
    quantity = '',
    delivery = '',
    support = '',
    policy = '',
  } = data
  const problems: Partial<Record<keyof Fields, string>> = {}
  if (!seller.trim())
    problems.seller = 'Enter the name your buyers will recognize.'
  if (!title.trim()) problems.title = 'Describe what you’re selling.'
  if (units(total) < 2n)
    problems.total =
      'Use at least 0.0000002 USDC and up to seven decimal places. Use a decimal point.'
  if (
    eventDate &&
    (eventDate < today() || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate))
  )
    problems.eventDate = 'Choose today or a future date.'
  if (quantity && !/^[1-9]\d{0,2}$/.test(quantity))
    problems.quantity = 'Enter a quantity from 1 to 999.'
  for (const [key, value] of Object.entries(data))
    if (
      typeof value === 'string' &&
      /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value)
    )
      problems[key as keyof Fields] = 'Remove hidden formatting characters.'
  function attrs(name: keyof Fields) {
    const invalid = !!(attempted && problems[name])
    return {
      name,
      'aria-invalid': invalid,
      'aria-describedby': invalid ? 'issue-' + name : undefined,
    }
  }
  function hint(name: keyof Fields) {
    return (
      attempted &&
      problems[name] && (
        <small className="issueProblem" role="alert" id={'issue-' + name}>
          {problems[name]}
        </small>
      )
    )
  }
  function update(patch: Partial<Fields>) {
    const fields = { ...data, ...patch }
    set(fields)
    err('')
    resume(undefined)
    remember(requestKey())
    if (!offline)
      try {
        sessionStorage.setItem(
          key,
          JSON.stringify({
            fields: { ...fields, reference: fields.reference.trim() || auto },
            until: Date.now() + 3600000,
          }),
        )
      } catch {}
  }
  async function open(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || review) return
    const form = e.currentTarget
    attempt(true)
    const field = Object.keys(problems)[0]
    if (field) {
      const input = form.elements.namedItem(field) as HTMLInputElement
      const panel = input?.closest('details')
      if (panel) panel.open = true
      requestAnimationFrame(() => input?.focus())
      return
    }
    err('')
    if (offline) {
      confirm('Practice receiving wallet')
      return
    }
    wait(true)
    try {
      const receiver = addr || (await connect())
      if (receiver) {
        const issue = await checkFunds(
          { address: receiver, amount: total, asset: 'receive' },
          AbortSignal.timeout(15000),
        )
        if (issue) {
          err(issue)
          return
        }
        confirm(receiver)
      }
    } catch {
      err('Could not check your receiving wallet. Reconnect and retry.')
    } finally {
      wait(false)
    }
  }
  async function create() {
    if (busy) return
    if (offline) {
      onDemo(
        {
          ...data,
          reference,
          merchant: review,
          status: 'allocating',
          me: -1,
          attempt: 1,
          shares: [],
          expires: Math.floor(Date.now() / 1000) + minutes * 60,
          id: 'demo',
        },
        { ...data, reference },
      )
      return
    }
    if (!addr || review !== addr) {
      err(
        'The wallet changed. Close this review and check the receiving account.',
      )
      return
    }
    wait(true)
    err('')
    try {
      const result = await authorized(
        'issue',
        {
          title: title.trim(),
          seller: seller.trim(),
          reference: reference.trim(),
          eventDate,
          quantity,
          delivery: delivery.trim(),
          support: support.trim(),
          policy: policy.trim(),
          total,
          minutes,
          merchant: review,
          requestId: request,
        },
        review,
      )
      discard()
      try {
        localStorage.setItem(
          'crew-merchant-profile-v1:' + review,
          JSON.stringify({
            seller: seller.trim(),
            delivery: delivery.trim(),
            support: support.trim(),
            policy: policy.trim(),
          }),
        )
      } catch {}
      if (saveTerms)
        try {
          sessionStorage.setItem(
            defaultsKey,
            JSON.stringify({
              delivery,
              support,
              policy,
              until: Date.now() + 3600000,
            }),
          )
        } catch {}
      onIssue(result)
    } catch (e) {
      err((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const time = names[intervals.indexOf(minutes)]
  const included = terms.filter(([name]) => !!data[name]?.trim())
  const extras =
    included.length +
    Number(!!quantity) +
    Number(!!eventDate) +
    Number(reference !== auto)
  const templateAvailable = terms.some(([name]) => defaults[name]?.trim())
  return (
    <>
      <div className="intro sellerIntro">
        <div className="eyebrow">
          {offline ? 'Seller demo' : 'Seller workspace'}
        </div>
        <h1>
          {!offline && seed
            ? 'Duplicate payment link'
            : 'Create a payment link'}
        </h1>
        <p>
          {!offline && seed
            ? 'Review the copied details. This order gets a new reference and link. No buyers or approvals carry over.'
            : offline
              ? 'Review the sample order, then try paying as the customer.'
              : 'Set one total. Your buyer can pay in full or split it with friends.'}
        </p>
      </div>
      <div className="grid sellerGrid">
        <form
          className="card editor invoiceForm"
          onSubmit={open}
          inert={busy}
          noValidate
        >
          {!offline && (
            <section
              className="sellerSetup"
              aria-label="Receiving wallet setup"
            >
              {!addr && (
                <ol>
                  <li>Connect Varial on Stellar Testnet.</li>
                  <li>Get test XLM and enable test USDC if prompted.</li>
                  <li>Enter the price to check how much you can receive.</li>
                </ol>
              )}
              <WalletCheck
                connect={connect}
                asset="receive"
                address={addr}
                amount={total}
              />
            </section>
          )}
          {saved && (
            <div className="box">
              <b>Unfinished order from this tab</b>
              <p>
                Available for one hour in this tab. Your wallet is never saved
                with the draft.
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="sub"
                  onClick={() => update(saved)}
                >
                  Restore
                </button>
                <button
                  type="button"
                  className="text"
                  onClick={() => {
                    resume(undefined)
                    discard()
                  }}
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          <label>
            Seller name
            <input
              required
              autoComplete="off"
              {...attrs('seller')}
              maxLength={80}
              value={seller}
              placeholder="e.g. Courtyard Live"
              onChange={(e) => update({ seller: e.target.value })}
            />
            {hint('seller')}
          </label>
          <label>
            What are you selling?
            <input
              required
              autoComplete="off"
              {...attrs('title')}
              maxLength={100}
              value={title}
              placeholder="e.g. Two tickets · Courtyard Sessions"
              onChange={(e) => update({ title: e.target.value })}
            />
            {hint('title')}
          </label>
          <div className="pair">
            <label>
              Total price
              <div className="field">
                <input
                  required
                  inputMode="decimal"
                  {...attrs('total')}
                  value={total}
                  placeholder="0.00"
                  onChange={(e) => update({ total: e.target.value })}
                />
                <span>
                  <Coin />
                  USDC
                </span>
              </div>
              {hint('total')}
            </label>
            <label>
              Expires in
              <div className="field">
                <Clock3 />
                <select
                  aria-describedby="seller-expiry"
                  value={minutes}
                  onChange={(e) => update({ minutes: +e.target.value })}
                >
                  {intervals.map((x, i) => (
                    <option value={x} key={x}>
                      {names[i]}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </div>
            </label>
          </div>
          <small id="seller-expiry">
            The timer starts when you create the link. All payers must finish
            signing before it expires.
          </small>
          <details className="sellerExtras">
            <summary>
              <span>
                Additional details{' '}
                <small>{extras ? extras + ' added' : 'Optional'}</small>
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <div className="extraFields">
              <label>
                Order reference
                <input
                  {...attrs('reference')}
                  maxLength={64}
                  value={data.reference}
                  autoComplete="off"
                  placeholder={auto}
                  onChange={(e) => update({ reference: e.target.value })}
                />
                <small>
                  We generate one automatically. Use your own ID if needed.
                  Reusing an ID with matching details reopens the original
                  order.
                </small>
                {hint('reference')}
              </label>
              <div className="invoiceDates">
                <label>
                  Event date (optional)
                  <input
                    {...attrs('eventDate')}
                    min={today()}
                    type="date"
                    value={eventDate}
                    onChange={(e) => update({ eventDate: e.target.value })}
                  />
                  {hint('eventDate')}
                </label>
                <label>
                  Quantity (optional)
                  <input
                    {...attrs('quantity')}
                    inputMode="numeric"
                    value={quantity}
                    placeholder="2"
                    maxLength={3}
                    onChange={(e) => update({ quantity: e.target.value })}
                  />
                  {hint('quantity')}
                </label>
              </div>
              <div className="invoiceSection">
                <b>Delivery and support</b>
                <small>
                  Buyers see these terms. You handle delivery and refunds.
                </small>
                {templateAvailable && (
                  <div className="templateBtns">
                    <button
                      className="text violet"
                      type="button"
                      onClick={() => update(defaults)}
                    >
                      Use previous terms
                    </button>
                    <button
                      className="text"
                      type="button"
                      onClick={() => {
                        reuse({})
                        try {
                          sessionStorage.removeItem(defaultsKey)
                        } catch {}
                      }}
                    >
                      Forget terms
                    </button>
                  </div>
                )}
              </div>{' '}
              {terms.map(([key, label, example]) => (
                <label key={key}>
                  {label}
                  <input
                    {...attrs(key)}
                    autoComplete="off"
                    maxLength={120}
                    value={data[key] || ''}
                    placeholder={example}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                  {hint(key)}
                </label>
              ))}
              {!offline && (
                <label className="termsChoice">
                  <input
                    type="checkbox"
                    checked={saveTerms}
                    onChange={(e) => save(e.target.checked)}
                  />
                  Reuse these terms in this tab for one hour.
                </label>
              )}
            </div>
          </details>
          {!review && error && <div role="alert">{error}</div>}
          <div className="issueFooter">
            <button className="primary" disabled={busy}>
              {busy
                ? 'Checking wallet…'
                : offline || addr
                  ? 'Review order'
                  : 'Connect & review'}
              {!offline && !addr ? <Wallet /> : <ArrowRight />}
            </button>
            <small>
              {offline
                ? 'Practice only. No links or payments leave this browser.'
                : 'Your draft stays in this tab for one hour.'}
            </small>
          </div>
        </form>
        <aside>
          <OrderPaper
            preview
            merchant={seller}
            title={title.trim()}
            total={problems.total ? '' : total}
            reference={reference}
          />
          {problems.total && total && (
            <p role="status">Check the total before review.</p>
          )}
          <div className="note">
            <UsersRound />
            <div>
              <b>{offline ? 'Try the buyer view' : 'Send one link'}</b>
              <p>
                {offline
                  ? 'Create the demo order to choose how to pay. No wallet is needed.'
                  : 'Share the link with one customer. They can invite friends privately. Track payment in My orders.'}
              </p>
            </div>
          </div>
          <div className="note">
            <Ticket />
            <div>
              <b>Wait for payment confirmation</b>
              <p>
                A signature alone doesn’t confirm payment. You handle delivery
                and any refunds.
              </p>
            </div>
          </div>
        </aside>
      </div>
      {review && (
        <Dialog
          title="Review seller order"
          close={() => {
            if (!busy) {
              confirm('')
              err('')
            }
          }}
        >
          <div className="box">
            <b>
              {title} · {reference}
            </b>
            <p>{seller} receives</p>
            <span className="price">
              {money(total)} <em>USDC</em>
            </span>
            <ReviewTime minutes={minutes} time={time} />
            <b>
              {offline
                ? 'Receiving wallet · Practice'
                : 'Receiving wallet · Stellar testnet'}
            </b>
            <code>{review}</code>
          </div>
          {(!!quantity || !!eventDate || !!included.length) && (
            <div>
              <b>
                {[quantity && 'Quantity ' + quantity, eventDate]
                  .filter(Boolean)
                  .join(' · ')}
              </b>
              <dl className="invoiceReview">
                {included.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{data[key]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <div className="handoffReview">
            <b>One link for your customer</b>
            <p>
              They can pay in full or invite friends to split. One buyer covers
              the network fee. Creating a link doesn’t reserve funds.
            </p>
          </div>
          <div className="note">
            <ShieldCheck />
            <p>
              {offline
                ? 'Next, follow your link as the customer in this demo.'
                : 'Check the address, then sign in Varial. This verifies wallet control only. Your seller name is unverified. No funds move.'}
            </p>
          </div>
          {error && <div role="alert">{error}</div>}
          <button className="primary" disabled={busy} onClick={create}>
            {busy
              ? 'Verifying order…'
              : offline
                ? 'Create demo order'
                : 'Verify & create order'}
            <ArrowRight />
          </button>
          <button
            className="text"
            disabled={busy}
            onClick={() => {
              confirm('')
              err('')
            }}
          >
            Edit order
          </button>
        </Dialog>
      )}
    </>
  )
}
