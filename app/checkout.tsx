'use client'
import { useEffect, useState } from 'react'
import { Wallet, ArrowRight, RefreshCw, CircleHelp } from 'lucide-react'
import { Logo, Dialog, Records } from './ui'
import { wallet, call, short, money, divide, type View } from './core'
import { authorized } from './identity'
import Landing from './landing'
import Room from './room'
import Seller, { type Fields } from './seller'
import { Guide, Setup } from './guide'
import './workspace.css'

export type Connect = () => Promise<string | undefined>
export function openOrder(data: { id: string; admin: string }) {
  location.hash = '#order/' + data.id + '/' + data.admin
}
type Order = Pick<
  View,
  | 'id'
  | 'reference'
  | 'title'
  | 'total'
  | 'status'
  | 'uncertain'
  | 'delivered'
  | 'expires'
  | 'attempt'
> & {
  paid: string
  count: number
  joined: number
  signed: number
  maxTime?: number
  serverTime: number
}
function status(o: Order) {
  if (o.uncertain) return 'Checking payment'
  if (o.delivered) return 'Delivered'
  if (o.status === 'settled') return 'Ready to deliver'
  if (['allocating', 'open'].includes(o.status) && o.expires <= o.serverTime)
    return 'Expired'
  return (
    (
      {
        allocating: 'Awaiting split',
        open:
          o.count && o.joined === o.count
            ? 'Leader can start signing'
            : o.joined + ' of ' + o.count + ' joined',
        pending: 'Checking payment',
        signing: o.signed + ' of ' + o.count + ' signed',
        expired: 'Expired',
        cancelled: 'Stopped',
        unpaid: 'Closed · unpaid',
        failed: 'Failed',
      } as Record<string, string>
    )[o.status] || o.status
  )
}
function History({ addr, connect }: { addr: string; connect: Connect }) {
  const [listed, showOwner] = useState('')
  const [list, set] = useState<Order[]>(),
    [reference, type] = useState(''),
    [busy, wait] = useState(false),
    [error, err] = useState('')
  async function load(ref?: string) {
    wait(true)
    err('')
    try {
      const merchant = addr || (await connect())
      if (!merchant) return
      const action = ref ? 'recover' : 'history',
        payload = ref ? { merchant, reference: ref.trim() } : { merchant }
      const result = await authorized(action, payload, merchant)
      if (ref) openOrder(result)
      else {
        showOwner(merchant)
        set(result.orders)
      }
    } catch (e) {
      err((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="orders">
      <div className="intro spread">
        <div>
          <div className="eyebrow">Seller workspace</div>
          <h1>My orders</h1>
        </div>
        <a href="#create" className="dark">
          New order
        </a>
      </div>
      <div className="card historyCard">
        <h2>{list ? 'Recent orders' : 'Recover your orders'}</h2>
        <p>
          Verify your receiving wallet to see its latest 30 orders or enter a
          reference to find a specific booking. Verification uses a message
          signature and moves no funds. Reconnect the same wallet after a
          session expires.
        </p>
        <form
          className="findOrder"
          onSubmit={(e) => {
            e.preventDefault()
            load(reference.trim())
          }}
        >
          <input
            value={reference}
            onChange={(e) => type(e.target.value)}
            maxLength={64}
            placeholder="Order reference (optional)"
            aria-label="Order reference"
          />
          <button className="primary" disabled={busy}>
            {busy
              ? 'Verifying…'
              : reference.trim()
                ? 'Find order'
                : list
                  ? 'Refresh orders'
                  : 'Verify & view orders'}
            <RefreshCw />
          </button>
        </form>
        {error && <div role="alert">{error}</div>}
        {list && listed === addr && (
          <div className="historyList">
            {!list.length && <p>No orders yet for this receiving wallet.</p>}
            {list.map((o) => (
              <button
                disabled={busy}
                key={o.id}
                onClick={async () => {
                  wait(true)
                  err('')
                  try {
                    openOrder(
                      await call('recover', {
                        merchant: addr,
                        reference: o.reference,
                      }),
                    )
                  } catch {
                    err('Verify your wallet again to refresh the list.')
                  } finally {
                    wait(false)
                  }
                }}
              >
                <span>
                  <b>{o.title}</b>
                  <small>
                    {o.reference} · Attempt {o.attempt}
                  </small>
                  <small>
                    {o.status === 'signing' ? 'Sign by' : 'Order deadline'}{' '}
                    {new Date(
                      (o.maxTime && o.status === 'signing'
                        ? o.maxTime
                        : o.expires) * 1000,
                    ).toLocaleString()}
                  </small>
                </span>
                <span>
                  <b>
                    {o.uncertain || o.status === 'pending'
                      ? 'Verifying'
                      : money(o.paid || '0') + ' paid'}{' '}
                    · {money(o.total)} USDC
                  </b>
                  <small>{status(o)}</small>
                  <small className="orderStep">
                    {o.delivered
                      ? 'View receipt'
                      : o.status === 'settled'
                        ? 'Issue pass'
                        : o.uncertain || o.status === 'pending'
                          ? 'Wait for verification'
                          : o.status === 'allocating'
                            ? 'Share setup link'
                            : o.status === 'open' || o.status === 'signing'
                              ? 'View progress'
                              : 'Review attempt'}
                  </small>
                </span>
                <ArrowRight />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
function example(count: number): View {
  return {
    id: 'demo',
    quantity: String(count),
    eventDate: '2027-03-20',
    delivery:
      'E-tickets by email within 24 hours of confirmation. No seats held before payment.',
    support: 'tickets@example.com',
    policy: 'Contact the seller for manual refunds if the event is cancelled.',
    seller: 'Courtyard Live',
    title: 'Courtyard Sessions',
    total: '10',
    reference: 'CS-1042',
    merchant: 'Courtyard Live · Demo wallet',
    attempt: 1,
    me: -1,
    status: 'allocating',
    expires: Math.floor(Date.now() / 1000) + 1800,
    shares: (count === 2 ? ['4', '6'] : divide('10', count)).map(
      (amount, i) => ({
        amount,
        name: ['Ada', 'Tobi', 'Amara', 'Jay', 'Zainab'][i],
      }),
    ),
  }
}
export default function Checkout({ offline = false }: { offline?: boolean }) {
  const [personal, selectPersonal] = useState('')
  const [route, go] = useState(''),
    [role, setRole] = useState<number>(),
    [addr, setAddr] = useState(''),
    [modal, show] = useState(''),
    [busy, wait] = useState(false),
    [error, err] = useState(''),
    [draft, preview] = useState<View>(),
    [seed, setSeed] = useState<Fields>(),
    [editor, reset] = useState(0)
  useEffect(() => {
    function move() {
      const next = location.hash
      setSeed(undefined)
      const preset = next.match(/^#demo\/([2-5])$/)
      setRole(undefined)
      selectPersonal('')
      go(next)
      show('')
      err('')
      preview(
        next === '#buyer'
          ? { ...example(2), status: 'open', me: 1 }
          : preset
            ? example(+preset[1])
            : undefined,
      )
      const saved =
        ['', '#home', '#steps', '#questions'].includes(next) &&
        history.state?.landing
      if (!saved && !['#steps', '#questions'].includes(next))
        window.scrollTo(0, 0)
      requestAnimationFrame(() => {
        if (location.hash !== next) return
        if (saved && Number.isFinite(saved.y)) {
          const trigger = Array.from(
            document.querySelectorAll<HTMLElement>('.front [data-route]'),
          ).find(
            (el) =>
              el.dataset.route === saved.from && el.getClientRects().length,
          )
          trigger?.focus({ preventScroll: true })
          window.scrollTo(0, saved.y)
          return
        }
        const t = document.querySelector<HTMLElement>(
          ['#steps', '#questions'].includes(next) ? next : 'main h1',
        )
        if (t) {
          t.tabIndex = -1
          t.focus({ preventScroll: true })
          if (next === '#steps' || next === '#questions') t.scrollIntoView()
        }
      })
    }
    move()
    window.addEventListener('hashchange', move)
    return () => window.removeEventListener('hashchange', move)
  }, [])
  function start(count: number) {
    location.hash = 'demo/' + count
  }
  function open(which: string) {
    err('')
    show(which)
  }
  // Clear stale UI on return from an extension or another tab. Signing also
  // rechecks the account and network immediately before and after the prompt.
  const [lost, disconnected] = useState('')
  useEffect(() => {
    if (!addr || draft || busy || offline) return
    let active = true,
      checking = false
    async function recheck() {
      if (document.hidden || checking) return
      checking = true
      try {
        const current = await wallet()
        if (current.address !== addr) throw Error('The active wallet changed.')
      } catch (e) {
        if (active) {
          setAddr('')
          disconnected((e as Error).message)
        }
      } finally {
        checking = false
      }
    }
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      active = false
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [addr, draft, busy, offline])
  async function connect() {
    if (offline || draft) return
    wait(true)
    err('')
    try {
      const { address } = await wallet(true)
      disconnected('')
      setAddr(address)
      show('')
      return address
    } catch (e) {
      err((e as Error).message)
      show('wallet')
    } finally {
      wait(false)
    }
  }
  async function forget() {
    wait(true)
    try {
      await call('logout', {})
      setAddr('')
      show('')
      if (route.startsWith('#order/')) location.replace('#history')
    } catch {
      err('Could not close the seller session. Reconnect and try again.')
    } finally {
      wait(false)
    }
  }
  function back() {
    if (draft && route === '#create') {
      preview(undefined)
      window.scrollTo(0, 0)
      return
    }
    if (draft || /^#(pay|lead)\//.test(route)) {
      location.hash = 'home'
      return
    }
    reset((x) => x + 1)
    location.hash = 'create'
  }
  if (['', '#home', '#steps', '#questions'].includes(route))
    return <Landing start={start} offline={offline} />
  const liveRoom = /^#(pay|lead|order)\//.test(route)
  const payer = role !== undefined && role >= 0
  const demo = !!draft || offline
  const room = !!draft || liveRoom
  return (
    <>
      <header className="workspace">
        <div className="workbar">
          <a href="#home" aria-label="CrewCheckout home">
            <Logo />
          </a>
          {!room && (
            <nav aria-label="Merchant">
              <a
                aria-current={route === '#create' ? 'page' : undefined}
                href="#create"
              >
                New order
              </a>
              {!offline && (
                <a
                  aria-current={route === '#history' ? 'page' : undefined}
                  href="#history"
                >
                  My orders
                </a>
              )}
              <button onClick={() => open('records')}>Testnet examples</button>
            </nav>
          )}
          <div className="rightBar">
            <span className="mode">
              {demo ? 'Practice · No funds' : 'Stellar testnet'}
            </span>
            {!demo && (
              <button className="dark" onClick={() => open('wallet')}>
                <Wallet />
                {addr ? short(addr) : 'Wallet'}
              </button>
            )}
            {room && demo && (
              <button
                className="icon"
                onClick={() => open('help')}
                aria-label="Help"
              >
                <CircleHelp />
              </button>
            )}
          </div>
        </div>
        {room && !demo && (
          <div className="roleLine">
            <strong>
              {payer
                ? 'My share'
                : role === -2
                  ? 'Your checkout'
                  : role === -1
                    ? 'Seller · Your order'
                    : 'Private checkout'}
            </strong>
            {demo ? (
              <span>Simulation · No funds</span>
            ) : (
              <button onClick={() => open('help')}>
                {payer ? 'Resume & get help' : 'Get help'}
              </button>
            )}
          </div>
        )}
      </header>
      <main>
        {lost && !demo && (
          <div className="box" role="alert">
            {lost}{' '}
            <button className="text violet" disabled={busy} onClick={connect}>
              Reconnect to continue
            </button>
          </div>
        )}
        {liveRoom && offline ? (
          <div className="card narrow">
            <h1>Open the original link</h1>
            <p>
              This practice file cannot open a testnet order. Return to your
              private link in the full app.
            </p>
            <a href="#home" className="text violet">
              Explore the demo
            </a>
          </div>
        ) : room ? (
          <Room
            key={(personal || route) + editor}
            openShare={selectPersonal}
            fromSplit={!!personal}
            onRole={setRole}
            draft={draft}
            route={personal || route}
            connect={connect}
            addr={addr}
            back={back}
          />
        ) : route === '#history' && !offline ? (
          <History addr={addr} connect={connect} />
        ) : route === '#create' ? (
          <Seller
            key={editor}
            offline={offline}
            addr={addr}
            connect={connect}
            onIssue={openOrder}
            seed={seed}
            onDemo={(v, fields) => {
              setSeed(fields)
              preview(v)
              window.scrollTo(0, 0)
            }}
          />
        ) : (
          <div className="card narrow">
            <h1>Link incomplete</h1>
            <p>Ask the sender to share your most recent personal link.</p>
            <a className="text violet" href="#home">
              Home
            </a>
          </div>
        )}
      </main>
      {modal && (
        <Dialog
          title={
            modal === 'records'
              ? 'Testnet examples'
              : modal === 'help'
                ? 'About this checkout'
                : 'Your wallet'
          }
          close={() => {
            if (!busy) show('')
          }}
        >
          {modal === 'records' ? (
            <Records />
          ) : modal === 'help' ? (
            <Guide role={role} demo={demo} />
          ) : (
            <>
              <Setup payer={payer} live={!demo} />
              {addr && (
                <div className="box">
                  <b>Connected wallet</b>
                  <code>{addr}</code>
                </div>
              )}
              <button className="primary" disabled={busy} onClick={connect}>
                {busy
                  ? 'Please wait…'
                  : addr
                    ? 'Reconnect wallet'
                    : 'Connect Varial wallet'}
              </button>
              {(addr || !room || role === -1) && (
                <button
                  className="text violet"
                  disabled={busy}
                  onClick={forget}
                >
                  {payer
                    ? 'Forget wallet'
                    : 'Forget wallet and lock seller orders'}
                </button>
              )}
              {error && <div role="alert">{error}</div>}
            </>
          )}
        </Dialog>
      )}
    </>
  )
}
