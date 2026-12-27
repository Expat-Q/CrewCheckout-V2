'use client'
import { useEffect, useState, useRef } from 'react'
import {
  LayoutDashboard,
  ShoppingBag,
  FilePlus2,
  FlaskConical,
  Wallet,
  ArrowRight,
  RefreshCw,
  CircleHelp,
  Plus,
  Search,
  Link2,
  Copy,
  Archive,
  ArchiveRestore,
} from 'lucide-react'
import { Logo, Dialog, Records } from './ui'
import {
  wallet,
  call,
  short,
  money,
  divide,
  decimal,
  units,
  type View,
} from './core'
import { LeaderShare } from './invites'
import { authorized } from './identity'
import { WalletCheck } from './wallet-check'
import { SandboxHome } from './sandbox-home'
import Landing from './landing'
import Room from './room'
import Seller, { type Fields } from './seller'
import { Guide, Setup } from './guide'
import './workspace.css'
import './paper.css'
import './overview.css'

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
  archived?: boolean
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
function Welcome({ addr, connect }: { addr: string; connect: Connect }) {
  const [issue, report] = useState('Checking')
  return (
    <section className="welcome">
      <div>
        <div className="eyebrow">Merchant setup</div>
        <h1>
          Your first <i>payment link.</i>
        </h1>
        <p>
          Connect the wallet where you want to receive USDC. Then set a price
          and share one link with your buyer.
        </p>
        <WalletCheck
          key={addr}
          connect={connect}
          asset="receive"
          address={addr}
          amount=""
          report={report}
        />
        <a
          className={addr && !issue ? 'primary' : 'text violet'}
          href="#create"
        >
          {addr && !issue ? 'Set the order total' : 'Enter order details first'}{' '}
          <ArrowRight />
        </a>
      </div>
      <div className="pocket" aria-hidden="true">
        <div></div>
        <div></div>
        <span>
          <Wallet /> CrewCheckout
        </span>
      </div>
    </section>
  )
}
function Overview({
  orders,
  more,
  view,
  busy,
}: {
  orders: Order[]
  more: boolean
  view: (o: Order) => void
  busy: boolean
}) {
  const paid = orders.filter((o) => o.status === 'settled' && !o.uncertain)
  const total = paid.reduce((sum, o) => sum + units(o.total), 0n)
  const [whole, fraction = ''] = decimal(total).split('.')
  const groups = [
    {
      label: 'ready for delivery',
      hint: 'Open an order to record delivery after fulfilment.',
      items: paid.filter((o) => !o.delivered && !o.archived),
    },
    {
      label: 'awaiting confirmation',
      hint: 'Hold delivery until payment is confirmed.',
      items: orders.filter((o) => o.uncertain || o.status === 'pending'),
    },
    {
      label: 'expiring within 10 minutes',
      hint: 'Check progress before the link expires.',
      items: orders
        .filter(
          (o) =>
            !o.uncertain &&
            !o.archived &&
            ['allocating', 'open'].includes(o.status) &&
            o.expires > o.serverTime &&
            o.expires - o.serverTime <= 600,
        )
        .sort((a, b) => a.expires - b.expires),
    },
  ].filter((group) => group.items.length)
  const recent = orders.filter((o) => !o.archived).slice(0, 5)
  if (!orders.length)
    return (
      <div className="card firstLink">
        <h2>Create your first payment link</h2>
        <p>
          Set a total and send one link to your buyer. They can pay alone or
          invite friends.
        </p>
        <a className="primary" href="#create">
          Create a payment link <ArrowRight />
        </a>
      </div>
    )
  return (
    <div className="merchantOverview">
      <div className="insights">
        <section>
          <h2>Payments received</h2>
          <strong>
            {whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.
            {fraction.padEnd(2, '0')} USDC
          </strong>
          <p>
            {paid.length} confirmed ·{' '}
            {more ? 'Latest ' + orders.length + ' orders' : 'All orders'}{' '}
            including archived
          </p>
        </section>
        <section>
          <h2>Needs attention</h2>
          {groups.map(({ label, hint, items }) => (
            <details key={label}>
              <summary>
                {items.length} {label}
              </summary>
              <p>{hint}</p>
              {items.map((o) => (
                <button key={o.id} disabled={busy} onClick={() => view(o)}>
                  <span>
                    {o.title}
                    <small>
                      {o.reference} · {money(o.total)} USDC
                    </small>
                  </span>
                  <ArrowRight aria-hidden="true" />
                </button>
              ))}
            </details>
          ))}
          {!groups.length && <p>No action needed for these orders.</p>}
          {more && <a href="#history">Check older orders →</a>}
        </section>
      </div>
      <div className="spread">
        <h2>Recent orders</h2>
        <a href="#history">View all →</a>
      </div>
      {!recent.length && (
        <p>All loaded orders are archived. Open My orders to view them.</p>
      )}
      {recent.map((o) => (
        <button
          key={o.id}
          disabled={busy}
          className="summaryOrder"
          onClick={() => view(o)}
        >
          <b>
            {o.title}
            <small>{o.reference}</small>
          </b>
          <span>{money(o.total)} USDC</span>
          <small
            className={
              o.uncertain || o.status === 'pending'
                ? 'checkingOrder'
                : o.status === 'settled'
                  ? 'paidOrder'
                  : ''
            }
          >
            {status(o)}
          </small>
          <ArrowRight aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
function History({
  overview,
  addr,
  connect,
  duplicate,
}: {
  addr: string
  connect: Connect
  overview: boolean
  duplicate: (d: Fields) => void
}) {
  const [listed, owner] = useState(''),
    [orders, set] = useState<Order[]>([]),
    [query, search] = useState(''),
    [filter, choose] = useState('All'),
    [busy, wait] = useState(false),
    [failure, err] = useState(''),
    [notice, say] = useState(''),
    [more, hasMore] = useState(false),
    [invite, show] = useState<{ url: string; title: string; total: string }>()
  const visible = !!addr && listed === addr
  const [offset, page] = useState(0)
  const inFlight = useRef(false)
  const current = useRef(addr)
  current.current = addr
  const report = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (failure) report.current?.scrollIntoView({ block: 'nearest' })
  }, [failure])
  useEffect(() => {
    if (!addr || addr !== listed) {
      show(undefined)
      if (listed) {
        owner('')
        set([])
        search('')
        choose('All')
      }
    }
  }, [addr, listed])
  async function perform(work: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    wait(true)
    err('')
    say('')
    try {
      await work()
    } catch (e) {
      err((e as Error).message)
    } finally {
      wait(false)
      inFlight.current = false
    }
  }
  async function load(mode: 'verify' | 'session' | 'more' | 'refresh') {
    const merchant = addr || (await connect())
    if (!merchant) return
    const payload = { merchant, offset: mode === 'more' ? offset : 0 }
    const result =
      mode === 'verify'
        ? await authorized('history', payload, merchant)
        : await call('history', payload)
    if (current.current && current.current !== merchant) return
    owner(merchant)
    hasMore(!!result.hasMore)
    page(payload.offset + result.orders.length)
    set(
      (prev) =>
        Array.from(
          new Map(
            [...(mode === 'more' ? prev : []), ...result.orders].map((o) => [
              o.id,
              o,
            ]),
          ).values(),
        ) as Order[],
    )
  }
  useEffect(() => {
    if (!addr || listed || busy) return
    let active = true
    call('history', { merchant: addr })
      .then((r) => {
        if (active) {
          owner(addr)
          set(r.orders)
          page(r.orders.length)
          hasMore(!!r.hasMore)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [addr, listed])
  const term = query.trim().toLowerCase()
  const matches = orders.filter((o) => {
    const group =
      o.uncertain || o.status === 'pending'
        ? 'Checking'
        : o.status === 'settled'
          ? 'Paid'
          : ['allocating', 'open', 'signing'].includes(o.status)
            ? 'Active'
            : o.status === 'expired'
              ? 'Expired'
              : 'Closed'
    return (
      (filter === 'Archived'
        ? o.archived
        : !o.archived && (filter === 'All' || filter === group)) &&
      [o.title, o.reference].some((s) => s.toLowerCase().includes(term))
    )
  })
  async function act(o: Order, action: string) {
    const key = await call('recover', {
      merchant: addr,
      reference: o.reference,
    })
    if (key.id !== o.id || current.current !== addr)
      throw Error('Verify this wallet and reopen the order.')
    if (action === 'view') return openOrder(key)
    const token = key.admin,
      id = o.id
    const v = (await call('get', { id, token })) as View & { minutes: number }
    if (
      v.merchant !== addr ||
      current.current !== addr ||
      v.me !== -1 ||
      v.attempt !== o.attempt
    )
      throw Error('Order changed. Refresh your payment links.')
    if (v.uncertain || v.status === 'pending')
      throw Error(
        'Payment is being checked. Open the original order for updates.',
      )
    if (action === 'share') {
      if (!v.leader || !['allocating', 'open', 'signing'].includes(v.status))
        throw Error('This link is closed. Refresh your payment links.')
      show({
        title: v.title,
        total: v.total,
        url:
          location.origin + location.pathname + '#lead/' + id + '/' + v.leader,
      })
    } else if (action === 'copy') {
      const {
        title,
        seller,
        total,
        minutes,
        eventDate,
        quantity,
        delivery,
        policy,
        support,
      } = v
      duplicate({
        title,
        seller,
        total,
        reference: '',
        minutes,
        eventDate,
        quantity,
        delivery,
        policy,
        support,
      })
    } else {
      await authorized(
        action,
        { id, token, reference: o.reference, attempt: o.attempt },
        addr,
      )
      set((prev) =>
        prev.map((row) =>
          row.id === id ? { ...row, archived: action === 'archive' } : row,
        ),
      )
      say(
        o.reference +
          (action === 'archive' ? ' moved to Archived.' : ' restored to All.'),
      )
    }
  }
  return (
    <section className="orders">
      <div className="intro spread">
        <div>
          <div className="eyebrow">Seller workspace</div>
          <h1>{overview ? 'Overview' : 'Payment links'}</h1>
        </div>
        <a href="#create" className="dark">
          <Plus /> New order
        </a>
      </div>
      {visible && overview && (
        <Overview
          orders={orders}
          more={more}
          busy={busy}
          view={(o) => perform(() => act(o, 'view'))}
        />
      )}
      <div
        className={
          visible && overview ? 'overviewFeedback' : 'card historyCard'
        }
      >
        {!visible ? (
          <>
            <h2>Find your payment links</h2>
            <p>
              Verify your receiving wallet to manage orders and download
              receipts. Signing this message moves no funds.
            </p>
            <button
              disabled={busy}
              className="primary"
              onClick={() => perform(() => load('verify'))}
            >
              {busy ? 'Verifying…' : 'Verify & view orders'}
            </button>
          </>
        ) : (
          <>
            {overview ? (
              <button
                className="text"
                disabled={busy}
                onClick={() => perform(() => load('refresh'))}
              >
                <RefreshCw /> Refresh overview
              </button>
            ) : (
              <>
                <div className="linkToolbar">
                  <label>
                    <Search />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                      placeholder="Search by title or reference"
                      aria-label="Search by title or reference"
                      maxLength={100}
                    />
                  </label>
                  <button
                    className="sub"
                    disabled={busy}
                    onClick={() => perform(() => load('refresh'))}
                  >
                    <RefreshCw />
                    Refresh
                  </button>
                </div>
                <div
                  className="linkFilter"
                  role="group"
                  aria-label="Order status"
                >
                  {[
                    'All',
                    'Active',
                    'Checking',
                    'Paid',
                    'Expired',
                    'Closed',
                    'Archived',
                  ].map((f) => (
                    <button
                      key={f}
                      aria-pressed={filter === f}
                      onClick={() => choose(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <small>
                  {more
                    ? 'Showing ' +
                      orders.length +
                      ' recent orders. Load more to search older links. '
                    : ''}
                  {filter === 'Archived'
                    ? 'Archived orders stay recoverable until the retention deadline.'
                    : 'All excludes archived orders.'}{' '}
                  Unused expired links lose their details after 7 days. Paid
                  receipts are kept.
                </small>
              </>
            )}
          </>
        )}
        <div ref={report} aria-live="polite">
          {failure && (
            <div role="alert">
              {failure}{' '}
              {visible && (
                <button
                  className="text violet"
                  onClick={() => perform(() => load('verify'))}
                >
                  Verify wallet again
                </button>
              )}
            </div>
          )}
          {notice && <p>{notice}</p>}
        </div>
        {visible && !overview && (
          <div aria-busy={busy}>
            {!matches.length && (
              <p>
                {!orders.length
                  ? 'Create your first order to get a private payment link.'
                  : 'No matching links in this view.'}
              </p>
            )}
            {matches.map((o) => {
              const pending = o.uncertain || o.status === 'pending',
                active =
                  !pending &&
                  ['open', 'allocating', 'signing'].includes(o.status),
                paid = o.status === 'settled',
                closed = !active && !pending && (!paid || o.delivered)
              const run = (action: string) => perform(() => act(o, action))
              return (
                <article className="linkRow" key={o.id}>
                  <div className="linkHeading">
                    <div>
                      <b>{o.title}</b>
                      <small>
                        {o.reference} · Attempt {o.attempt}
                      </small>
                    </div>
                    <div>
                      <b>{money(o.total)} USDC</b>
                      <small className={paid ? 'linkPaid' : 'linkState'}>
                        {status(o)}
                      </small>
                    </div>
                  </div>
                  {active && (
                    <small>
                      {o.status === 'signing' ? 'Sign' : 'Join'} by{' '}
                      {new Date(
                        (o.maxTime || o.expires) * 1000,
                      ).toLocaleString()}
                    </small>
                  )}
                  <div className="linkButtons">
                    <button
                      className="text violet"
                      disabled={busy}
                      onClick={() => run('view')}
                    >
                      {paid
                        ? 'View receipt'
                        : pending
                          ? 'Check payment'
                          : active
                            ? 'Manage order'
                            : o.archived
                              ? 'View order'
                              : 'Review & renew'}
                      <ArrowRight />
                    </button>
                    {active && (
                      <button
                        disabled={busy}
                        className="text"
                        onClick={() => run('share')}
                      >
                        <Link2 />
                        Share link
                      </button>
                    )}
                    {!pending && (
                      <button
                        disabled={busy}
                        className="text"
                        onClick={() => run('copy')}
                      >
                        <Copy />
                        Duplicate
                      </button>
                    )}
                    {closed && (
                      <button
                        disabled={busy}
                        className="text"
                        onClick={() =>
                          run(o.archived ? 'unarchive' : 'archive')
                        }
                      >
                        {o.archived ? (
                          <>
                            <ArchiveRestore />
                            Restore
                          </>
                        ) : (
                          <>
                            <Archive />
                            Archive
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
            {more && (
              <button
                className="sub"
                disabled={busy}
                onClick={() => perform(() => load('more'))}
              >
                Load older orders
              </button>
            )}
            {term && (
              <button
                className="text violet"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    const key = await call('recover', {
                      merchant: addr,
                      reference: query.trim(),
                    })
                    if (current.current === addr) openOrder(key)
                  })
                }
              >
                Open exact reference across all orders
              </button>
            )}
          </div>
        )}
      </div>
      {visible && invite && (
        <LeaderShare {...invite} close={() => show(undefined)} />
      )}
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
export default function Checkout({
  offline = false,
  hosted = false,
  sandbox = false,
}: {
  offline?: boolean
  hosted?: boolean
  sandbox?: boolean
}) {
  const copy = useRef<Fields | undefined>(undefined)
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
      setSeed(next === '#create' ? copy.current : undefined)
      copy.current = undefined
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
        ['', '#home', '#steps', '#uses', '#questions'].includes(next) &&
        history.state?.landing
      if (!saved && !['#steps', '#uses', '#questions'].includes(next))
        window.scrollTo(0, 0)
      requestAnimationFrame(() => {
        if (location.hash !== next) return
        if (saved && Number.isFinite(saved.y)) {
          const trigger = Array.from(
            document.querySelectorAll<HTMLElement>('.paperHome [data-route]'),
          ).find(
            (el) =>
              el.dataset.route === saved.from && el.getClientRects().length,
          )
          trigger?.focus({ preventScroll: true })
          window.scrollTo(0, saved.y)
          return
        }
        const t = document.querySelector<HTMLElement>(
          ['#steps', '#uses', '#questions'].includes(next) ? next : 'main h1',
        )
        if (t) {
          t.tabIndex = -1
          t.focus({ preventScroll: true })
          if (next === '#steps' || next === '#uses' || next === '#questions')
            t.scrollIntoView()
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
  if (['', '#home', '#steps', '#uses', '#questions'].includes(route))
    return sandbox ? (
      <SandboxHome />
    ) : (
      <Landing start={start} offline={offline} hosted={hosted} />
    )
  const liveRoom = /^#(pay|lead|order)\//.test(route)
  const payer = role !== undefined && role >= 0
  const demo = !!draft || offline
  const room = !!draft || liveRoom
  const merchant =
    !room &&
    !offline &&
    ['#create', '#history', '#overview', '#setup'].includes(route)
  return (
    <>
      <header className={merchant ? 'workspace business' : 'workspace'}>
        <div className="workbar">
          <a href="#home" aria-label="CrewCheckout home">
            <Logo />
          </a>
          {merchant && (
            <nav aria-label="Merchant">
              <a
                href="#overview"
                aria-current={route === '#overview' ? 'page' : undefined}
              >
                <LayoutDashboard />
                Overview
              </a>
              <a
                href="#history"
                aria-current={route === '#history' ? 'page' : undefined}
              >
                <ShoppingBag />
                My orders
              </a>
              <a
                href="#create"
                aria-current={route === '#create' ? 'page' : undefined}
              >
                <FilePlus2 />
                New order
              </a>
              <button onClick={() => open('records')}>
                <FlaskConical />
                Examples
              </button>
            </nav>
          )}
          {!room && !merchant && (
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
              {demo ? 'Practice · No funds' : 'Stellar Testnet · No real funds'}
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
            leaderRoute={personal ? route : undefined}
            onRole={setRole}
            draft={draft}
            route={personal || route}
            connect={connect}
            addr={addr}
            back={back}
          />
        ) : route === '#setup' && !offline ? (
          <Welcome addr={addr} connect={connect} />
        ) : (route === '#history' || route === '#overview') && !offline ? (
          <History
            overview={route === '#overview'}
            addr={addr}
            connect={connect}
            duplicate={(fields) => {
              copy.current = fields
              reset((n) => n + 1)
              location.hash = 'create'
            }}
          />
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
