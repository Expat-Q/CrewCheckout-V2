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
import { authorized } from './identity'
import { Coin, Pass, Dialog } from './ui'

const intervals = [15, 30, 60, 120, 1440]
const names = ['15 minutes', '30 minutes', '1 hour', '2 hours', '24 hours']
const key = 'crew-unsent-v3'
const terms = [
  [
    'delivery',
    'Delivery promise',
    'Send tickets by email within 1 hour of payment',
  ],
  ['support', 'Support contact', 'e.g. tickets@example.org or a phone number'],
  [
    'policy',
    'Hold, cancellation and refunds',
    'Seats held until expiry. Full refund if we cancel.',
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
function initial(offline: boolean): Fields {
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
    : { seller: '', title: '', reference: '', total: '', minutes: 30 }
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
  const [saved, resume] = useState(() => (offline ? undefined : restore()))
  const [data, set] = useState(() =>
    offline && seed ? seed : initial(offline),
  )
  const [review, confirm] = useState(''),
    [error, err] = useState(''),
    [busy, wait] = useState(false)
  const [request, remember] = useState(requestKey)
  const { title, total, minutes, reference, seller } = data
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
  if (!title.trim()) problems.title = 'Describe the group booking.'
  if (!reference.trim()) problems.reference = 'Use your unique booking ID.'
  if (units(total) < 2n)
    problems.total =
      'Use at least 0.0000002 USDC and up to seven decimal places. Use a decimal point.'
  if (
    !eventDate ||
    eventDate < today() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)
  )
    problems.eventDate = 'Choose today or a future date.'
  if (!/^[1-9]\d{0,2}$/.test(quantity))
    problems.quantity = 'Enter 1 to 999 tickets.'
  for (const [key] of terms)
    if (!data[key]?.trim())
      problems[key] = 'Provide this information for your buyers.'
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
          JSON.stringify({ fields, until: Date.now() + 3600000 }),
        )
      } catch {}
  }
  async function open(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    attempt(true)
    const field = Object.keys(problems)[0]
    if (field) {
      const input = form.elements.namedItem(field) as HTMLInputElement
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
      if (receiver) confirm(receiver)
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
          merchant: review,
          status: 'allocating',
          me: -1,
          attempt: 1,
          shares: [],
          expires: Math.floor(Date.now() / 1000) + minutes * 60,
          id: 'demo',
        },
        data,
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
      onIssue(result)
    } catch (e) {
      err((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const time = names[intervals.indexOf(minutes)]
  return (
    <>
      <div className="intro sellerIntro">
        <div className="eyebrow">
          {offline ? 'Seller demo' : 'Seller workspace'}
        </div>
        <h1>Create a group order</h1>
        <p>Set one price. Your buyer will split it with their group.</p>
      </div>
      <div className="grid sellerGrid">
        <form className="card editor invoiceForm" onSubmit={open} noValidate>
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
          <label>
            Order reference
            <input
              required
              {...attrs('reference')}
              maxLength={64}
              value={reference}
              autoComplete="off"
              placeholder="e.g. CS-1042"
              onChange={(e) => update({ reference: e.target.value })}
            />
            <small>
              Use your booking ID. Reusing a reference opens the existing order
              if the details match.
            </small>
            {hint('reference')}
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
          <div className="invoiceSection">
            <b>Ticket details</b>
            <small>
              Buyers see these terms before signing. You handle inventory,
              delivery and any refunds manually.
            </small>
          </div>
          <div className="invoiceDates">
            <label>
              Event date
              <input
                {...attrs('eventDate')}
                required
                min={today()}
                type="date"
                value={eventDate}
                onChange={(e) => update({ eventDate: e.target.value })}
              />
              {hint('eventDate')}
            </label>
            <label>
              Tickets
              <input
                {...attrs('quantity')}
                required
                inputMode="numeric"
                value={quantity}
                placeholder="2"
                maxLength={3}
                onChange={(e) => update({ quantity: e.target.value })}
              />
              {hint('quantity')}
            </label>
          </div>
          {terms.map(([key, label, example]) => (
            <label key={key}>
              {label}
              <input
                {...attrs(key)}
                required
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
            <div className="invoiceReady">
              <b>Before you connect</b>
              <ul>
                <li>Use a single-signer Varial wallet on Stellar Testnet.</li>
                <li>
                  Check your USDC trustline. This lets your wallet hold test
                  USDC and must have room for the full price.
                </li>
                <li>
                  Buyers join first and return to sign together before the
                  shorter signing deadline. No funds are reserved. One buyer
                  covers the network fee, even if an included payment fails.
                </li>
              </ul>
            </div>
          )}
          {!review && error && <div role="alert">{error}</div>}
          <div className="issueFooter">
            <button className="primary" disabled={busy}>
              {busy
                ? 'Connecting…'
                : offline || addr
                  ? 'Review order'
                  : 'Connect & review'}
              {!offline && !addr ? <Wallet /> : <ArrowRight />}
            </button>
            <small>
              {offline
                ? 'Practice only. No links or payments leave this browser.'
                : 'Your receiving wallet must accept test USDC on Stellar.'}
            </small>
          </div>
        </form>
        <aside>
          <div className="previewHead spread">
            <h2>Payment request</h2>
            <span className="pill">Preview</span>
          </div>
          {problems.total ? (
            <div className="invoiceReady" role="status">
              {total
                ? 'Check the total before review.'
                : 'Enter a price to preview the request.'}
            </div>
          ) : (
            <Pass
              title={title.trim() || 'Your group order'}
              shares={[]}
              mini
              total={total}
              time={time}
            />
          )}
          <div className="orderMeta">
            <span>{seller || 'Seller'}</span>
            <b>{reference || 'Order reference'}</b>
          </div>
          <div className="note">
            <UsersRound />
            <div>
              <b>One link for the group leader</b>
              <p>
                The leader assigns two to five shares and privately invites each
                buyer. The leader may also pay a share.
              </p>
            </div>
          </div>
          <div className="note">
            <Ticket />
            <div>
              <b>Payment and delivery are separate</b>
              <p>
                A payment request is not a ticket. Wait for confirmed payment
                before releasing tickets. CrewCheckout doesn’t hold inventory or
                deliver passes.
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
            <p>You will receive · {seller}</p>
            <span className="price">
              {money(total)} <em>USDC</em>
            </span>
            <ReviewTime minutes={minutes} time={time} />
            <b>Receiving wallet · Stellar testnet</b>
            <code>{review}</code>
          </div>
          <div>
            <b>
              {quantity} {quantity === '1' ? 'ticket' : 'tickets'} · {eventDate}
            </b>
            <dl className="invoiceReview">
              {terms.map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{data[key]}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="handoffReview">
            <b>Who pays and who sends invitations?</b>
            <p>
              You share one setup link privately. The leader splits the total,
              chooses a buyer to cover the network fee, optionally restricts
              each share to a wallet and sends invitations manually. No buyers
              are assigned yet.
            </p>
          </div>
          <div className="note">
            <ShieldCheck />
            <p>
              {offline
                ? 'Next, open the group leader’s view to split the order.'
                : 'Confirm this exact address. Sign a message to prove wallet control. Your display name is self-reported. No funds move during setup.'}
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
