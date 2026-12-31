import { useEffect, useRef, useState, type FormEvent } from 'react'
import { authorized } from './identity'
import { call, short, money, CheckoutError } from './core'
import { ticketSchedule } from '../service/ticket-time.mjs'
import './tickets.css'

type Props = { addr: string; openWallet: () => void; id?: string }
type Tier = { name: string; capacity: number; price: string; available: number }
type Listing = {
  id: string
  title: string
  seller: string
  merchant: string
  venue: string
  eventDate: string
  eventTime?: string
  timeZone?: string
  salesCloseAt?: number
  serverTime?: number
  support: string
  tiers: Tier[]
  closed: boolean
}
const request = () => crypto.randomUUID().replaceAll('-', '')
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Please try again.'

function when(event: Listing) {
  return [event.eventDate, event.eventTime, event.timeZone]
    .filter(Boolean)
    .join(' ')
}
function cutoff(event: Listing) {
  if (!event.salesCloseAt || !event.timeZone)
    return 'Sales paused. This listing has no confirmed start time.'
  return (
    'Sales close ' +
    new Date(event.salesCloseAt * 1000).toLocaleString('en-GB', {
      timeZone: event.timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }) +
    ' (' +
    event.timeZone +
    ').'
  )
}
function ScheduleFields() {
  const [localZone, setZone] = useState('UTC')
  const [options, update] = useState(['UTC'])
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const names = Intl.supportedValuesOf?.('timeZone') || []
    update(Array.from(new Set([zone, 'UTC', 'Africa/Lagos', ...names])))
    setZone(zone)
  }, [])
  return (
    <>
      <div className="pair">
        <label>
          Event date
          <input required type="date" name="eventDate" />
        </label>
        <label>
          Start time
          <input required type="time" name="eventTime" />
        </label>
      </div>
      <label>
        Venue time zone
        <select
          name="timeZone"
          value={localZone}
          onChange={(e) => setZone(e.target.value)}
        >
          {options.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
      </label>
      <label>
        Close sales earlier (optional)
        <input type="datetime-local" name="salesClose" />
        <small>
          Sales close 15 minutes before the start unless you choose an earlier
          time. Both times use the venue time zone.
        </small>
      </label>
    </>
  )
}
function LinkCard({ event }: { event: Listing }) {
  const url = location.href.split('#')[0] + '#event/' + event.id
  const [copied, set] = useState(false)
  return (
    <div className="card ticketLink">
      <h2>{event.title}</h2>
      <p>
        {when(event)} · {event.venue}
      </p>
      {!event.salesCloseAt && (
        <p>
          Sales paused. Publish a new event with the exact start time. Allow for
          existing orders when setting capacity.
        </p>
      )}
      <a className="text" href={'#checkin/' + event.id}>
        Check in guests
      </a>
      <input
        readOnly
        aria-label="Public event link"
        onFocus={(e) => e.target.select()}
        value={url}
      />
      <div className="pair">
        <button
          className="sub"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url)
              set(true)
            } catch {
              set(false)
            }
          }}
        >
          {copied ? 'Copied' : 'Copy event link'}
        </button>
        <a className="primary" href={url}>
          View tickets
        </a>
      </div>
    </div>
  )
}
export function Tickets({ addr, openWallet, id }: Props) {
  const [count, change] = useState(1),
    [busy, wait] = useState(false),
    [error, warn] = useState('')
  const [events, save] = useState<Listing[]>([]),
    [more, show] = useState(false),
    [event, set] = useState<Listing>()
  const [chosen, pick] = useState(0),
    [version, refresh] = useState(0),
    [published, finish] = useState(false)
  const previous = useRef({ key: '', requestId: '' })
  function requestId(key: string) {
    if (previous.current.key !== key)
      previous.current = { key, requestId: request() }
    return previous.current.requestId
  }
  useEffect(() => {
    if (!id) return
    let active = true
    call('event', { id })
      .then((data) => {
        if (active) {
          set(data)
          pick(
            Math.max(
              0,
              data.tiers.findIndex((t: Tier) => t.available > 0),
            ),
          )
          warn('')
        }
      })
      .catch((e) => {
        if (active) warn(message(e))
      })
    return () => {
      active = false
    }
  }, [id, version])
  useEffect(() => {
    if (!event || event.closed || !event.serverTime || !event.salesCloseAt)
      return
    const ms = (event.salesCloseAt - event.serverTime) * 1000
    if (ms > 2147483647) return
    const timer = setTimeout(
      () => set({ ...event, closed: true }),
      Math.max(0, ms),
    )
    return () => clearTimeout(timer)
  }, [event])
  async function run(fn: () => Promise<void>) {
    if (busy) return
    if (!addr) return openWallet()
    wait(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  function publish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const field = (key: string) => String(data.get(key) || '').trim()
    const details = {
      merchant: addr,
      seller: field('seller'),
      title: field('title'),
      venue: field('venue'),
      support: field('support'),
      eventDate: field('eventDate'),
      eventTime: field('eventTime'),
      timeZone: field('timeZone'),
      salesClose: field('salesClose'),
      tiers: Array.from({ length: count }, (_, i) => ({
        name: field('name' + i),
        price: field('price' + i),
        capacity: Number(field('capacity' + i)),
      })),
    }
    void run(async () => {
      const { salesCloseAt } = ticketSchedule(details)
      if (salesCloseAt <= Date.now() / 1000)
        throw Error('Choose a future sales deadline and event start time.')
      const { id } = await authorized(
        'publishEvent',
        { ...details, requestId: requestId(JSON.stringify(details)) },
        addr,
      )
      save([await call('event', { id })])
      finish(true)
      show(false)
    })
  }
  function history(offset: number) {
    void run(async () => {
      const result = await authorized(
        'myEvents',
        { merchant: addr, offset },
        addr,
      )
      save(offset ? [...events, ...result.events] : result.events)
      show(result.hasMore)
      if (!result.events.length) warn('No events yet for this wallet.')
    })
  }
  const [links, restore] = useState<
    Array<{
      id: string
      leader: string
      title: string
      reference: string
      status: string
    }>
  >([])
  const [owner, identify] = useState('')
  function recover() {
    void run(async () => {
      const result = await authorized('myTickets', { id, buyer: addr }, addr)
      identify(addr)
      restore(result.links)
      if (!result.links.length)
        warn('No active or paid tickets for this wallet at this event.')
    })
  }
  const [ended, markEnded] = useState(false)
  function reserve() {
    void run(async () => {
      markEnded(false)
      const order = await authorized(
        'reserveTicket',
        {
          buyer: addr,
          id,
          tier: chosen,
          requestId: requestId(id + '-' + chosen + '-' + addr),
        },
        addr,
      ).catch((error) => {
        if (error instanceof CheckoutError && error.status === 410) {
          previous.current.key = ''
          markEnded(true)
        }
        throw error
      })
      location.hash = 'lead/' + order.id + '/' + order.leader
    })
  }
  const notice = error && (
    <p role="alert" className="ticketError">
      {error}
    </p>
  )
  if (id)
    return (
      <section className="orders tickets">
        <div className="intro sellerIntro">
          <div className="eyebrow">Event tickets · Testnet</div>
          <h1>{event?.title || 'Event tickets'}</h1>
          {event && (
            <p>
              {when(event)} · {event.venue}
            </p>
          )}
        </div>
        {event && (
          <div className="card invoiceForm">
            <div>
              <strong>{event.seller}</strong>
              <p>
                Confirm the organizer’s wallet before paying. Anyone can publish
                an event.
              </p>
              <code>{event.merchant}</code>
            </div>
            {event.tiers.map((t, i) => (
              <button
                key={i}
                className="ticketChoice"
                aria-pressed={chosen === i}
                disabled={busy || event.closed || !t.available}
                onClick={() => pick(i)}
              >
                <span>
                  <strong>{t.name}</strong>
                  <small>
                    {t.available
                      ? t.available + ' available'
                      : 'Sold out or held'}
                  </small>
                </span>
                <strong>{money(t.price)} USDC</strong>
              </button>
            ))}
            <p>
              One ticket admits one person. Hold it for 15 minutes, then pay in
              full or split with friends. Save your private checkout link to
              show your code at entry.
            </p>
            {event.closed ? (
              <strong>Sales closed</strong>
            ) : (
              <button
                className="primary"
                disabled={busy || !event.tiers[chosen]?.available}
                onClick={reserve}
              >
                {busy
                  ? 'Check your wallet…'
                  : !addr
                    ? 'Connect wallet'
                    : ended
                      ? 'Start a new hold'
                      : 'Hold ticket'}
              </button>
            )}
            <p>
              {cutoff(event)} Contact the organizer for cancellations or refunds
              · {event.support}
            </p>
          </div>
        )}
        {event && (
          <>
            <button className="sub" disabled={busy} onClick={recover}>
              {addr ? 'Find my tickets' : 'Connect to find my tickets'}
            </button>
            {addr === owner &&
              links.map((link) => (
                <a
                  className="card ticketLink"
                  key={link.id}
                  href={'#lead/' + link.id + '/' + link.leader}
                >
                  {link.title} · {link.status}
                  <small>{link.reference}</small>Open private checkout →
                </a>
              ))}
          </>
        )}
        {notice}
        <button
          className="text"
          disabled={busy}
          onClick={() => refresh(version + 1)}
        >
          Refresh availability
        </button>
      </section>
    )
  return (
    <section className="orders tickets">
      <div className="intro sellerIntro">
        <div className="eyebrow">Ticket sales · Testnet</div>
        <h1>{published ? 'Your event is ready' : 'Sell tickets'}</h1>
        <p>
          {published
            ? 'Share this public link. Each buyer gets a separate private checkout.'
            : 'Set your prices and capacity. Buyers can pay alone or split one ticket.'}
        </p>
      </div>
      <a href="#checkin" className="text">
        Check in by ticket reference →
      </a>
      {!addr ? (
        <button className="primary" onClick={openWallet}>
          Connect wallet
        </button>
      ) : (
        <>
          {!published && (
            <button className="text" disabled={busy} onClick={() => history(0)}>
              View my events
            </button>
          )}
          {events.map((event) => (
            <LinkCard event={event} key={event.id} />
          ))}
          {more && (
            <button
              className="text"
              disabled={busy}
              onClick={() => history(events.length)}
            >
              Load older events
            </button>
          )}
          {published ? (
            <>
              <p>
                Use Check in guests to verify the buyer’s reference and private
                entry code.
              </p>
              <a className="primary" href="#history">
                Open payments
              </a>
              <button
                className="text"
                onClick={() => {
                  finish(false)
                  save([])
                  previous.current.key = ''
                }}
              >
                Create another event
              </button>
            </>
          ) : (
            <form className="card invoiceForm" onSubmit={publish}>
              <label>
                Organizer
                <input required name="seller" maxLength={60} />
              </label>
              <label>
                Event name
                <input required name="title" maxLength={60} />
              </label>
              <label>
                Venue
                <input
                  required
                  name="venue"
                  placeholder="Example · Lagos City Hall"
                  maxLength={80}
                />
              </label>
              <ScheduleFields />
              <label>
                Public support contact
                <input
                  required
                  name="support"
                  maxLength={120}
                  placeholder="Email or phone"
                />
              </label>
              {Array.from({ length: count }, (_, i) => (
                <div key={i} className="ticketTier">
                  <label>
                    Ticket type {i + 1}
                    <input
                      required
                      name={'name' + i}
                      maxLength={32}
                      placeholder={i ? 'VIP' : 'Regular'}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      Price (USDC)
                      <input
                        required
                        name={'price' + i}
                        inputMode="decimal"
                        maxLength={18}
                      />
                    </label>
                    <label>
                      Quantity
                      <input
                        required
                        name={'capacity' + i}
                        type="number"
                        min="1"
                        max="100"
                      />
                    </label>
                  </div>
                </div>
              ))}
              <div className="spread">
                {count < 5 && (
                  <button
                    type="button"
                    className="text"
                    onClick={() => change(count + 1)}
                  >
                    + Add ticket type
                  </button>
                )}
                {count > 1 && (
                  <button
                    type="button"
                    className="text"
                    onClick={() => change(count - 1)}
                  >
                    Remove last type
                  </button>
                )}
              </div>
              <p>
                Check the details before publishing. Prices and quantities are
                fixed. Payments go to {short(addr)}.
              </p>
              <button className="primary" disabled={busy}>
                {busy ? 'Check your wallet…' : 'Publish event'}
              </button>
            </form>
          )}
        </>
      )}
      {notice}
    </section>
  )
}
