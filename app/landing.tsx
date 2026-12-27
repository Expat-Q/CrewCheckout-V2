import { useState, useEffect } from 'react'
import {
  Link2,
  UsersRound,
  ReceiptText,
  Check,
  ArrowUpRight,
  Play,
  Plus,
  Minus,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react'
import { Logo, Mark, Records, Dialog } from './ui'

import { divide, units, money } from './core'

const questions = [
  [
    'When should we use a group checkout?',
    'Use it when the seller must sell the whole booking together and everyone has a wallet and can sign at the same time. Nobody has to pay upfront and chase reimbursements. For seats that can be sold individually, separate links let each buyer pay on their own schedule.',
  ],
  [
    'Who sends the invitations?',
    'The seller sends a private link to one customer. That customer can pay in full or split the bill. The organizer adds each payer, chooses whether to take a share and sends each friend a private invitation.',
  ],
  [
    'I already have a link. Where do I join?',
    'Open the complete private link in a browser that supports your wallet. It opens your assigned role directly. Check the seller, address, order reference and amount before continuing. If the link was replaced, ask the group leader for a new one.',
  ],
  [
    'How do you know who is paying?',
    'Each payer signs a wallet verification message to join. The group leader can limit a share to a known public address. Otherwise, the first eligible wallet proving control takes it. Names are self-reported. Confirm identities privately before sharing links.',
  ],
  [
    'Why do I approve twice?',
    'The first approval proves control of your wallet. It reserves no funds. When everyone is online, the leader starts signing. Reopen your invite and sign before the earlier of the order deadline or the five-minute signing deadline.',
  ],
  [
    'Who pays the fee if I choose XLM?',
    'The leader chooses one buyer to pay the network fee for the whole group. That person agrees before joining. If that is you, the fee is added to your payment, even if you pay in USDC. A spending limit covers the XLM converted into test USDC. The network fee is separate.',
  ],
  [
    'What do we need for testnet?',
    'Use separate Varial wallets on Stellar Testnet. The seller and anyone paying directly in test USDC need an authorized trustline, which allows the wallet to hold this asset. XLM payments require a quote and your spending limit. The designated fee payer also needs XLM for the network fee.',
  ],
  [
    'What if a friend drops out?',
    'Without all signatures the app cannot submit the group payment. If a result is still being checked, do not pay again. A failed transaction may still incur a network fee.',
  ],
  [
    'Does payment issue tickets?',
    'The seller handles reservations, ticket delivery, cancellations and refunds. Confirm their terms before paying. A checkout page is a payment request and does not reserve seats.',
  ],
]
export default function Landing({
  start,
  offline,
  hosted,
}: {
  hosted: boolean
  start: (count: number) => void
  offline: boolean
}) {
  const [count, change] = useState(3)
  const [receipt, inspect] = useState(false)
  const [menu, expand] = useState(false)
  const [amount, setAmount] = useState('300')
  const shares = units(amount) >= BigInt(count) ? divide(amount, count) : []
  useEffect(() => {
    if (!menu) return
    const nav = document.getElementById('home-links')!
    const toggle = document.querySelector<HTMLButtonElement>('.navToggle')!
    nav.querySelector('button')?.focus({ preventScroll: true })
    function dismiss(event: Event) {
      if (
        event.target instanceof Node &&
        !nav.contains(event.target) &&
        !toggle.contains(event.target)
      )
        expand(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [menu])
  // Cache only public landing-page positions. Private checkout URLs stay out of custom state.
  function markReturn(event: React.MouseEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const control = (event.target as HTMLElement).closest<HTMLElement>(
      'button[data-route],a[href^="#"]',
    )
    if (!control) return
    const from = menu ? 'menu' : control.dataset.route
    const landing = {
      from,
      y: window.scrollY,
      count,
      amount,
      open: Array.from(document.querySelectorAll('#questions details')).map(
        (el) => el.hasAttribute('open'),
      ),
    }
    try {
      history.replaceState({ ...history.state, landing }, '')
    } catch {}
  }
  useEffect(() => {
    function restore() {
      const saved = history.state?.landing
      if (
        !saved ||
        !['', '#home', '#steps', '#uses', '#questions'].includes(location.hash)
      )
        return
      if (typeof saved.amount === 'string') setAmount(saved.amount)
      if (Number.isInteger(saved.count) && saved.count >= 2 && saved.count <= 5)
        change(saved.count)
      document
        .querySelectorAll<HTMLDetailsElement>('#questions details')
        .forEach((el, i) => {
          el.open = saved.open?.[i] === true
        })
    }
    restore()
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  function scroll(id: string) {
    expand(false)
    if (location.hash !== '#' + id) {
      location.hash = id
      return
    }
    const section = document.getElementById(id)
    if (section) {
      section.tabIndex = -1
      section.focus({ preventScroll: true })
      section.scrollIntoView()
    }
  }
  function records() {
    expand(false)
    if (menu) document.querySelector<HTMLButtonElement>('.navToggle')?.focus()
    inspect(true)
  }
  return (
    <div
      className="paperHome"
      onClickCapture={markReturn}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && menu) {
          expand(false)
          document.querySelector<HTMLButtonElement>('.navToggle')?.focus()
        }
      }}
    >
      <header className="mast">
        <div className="frame">
          <a
            href="#home"
            aria-label="CrewCheckout home"
            onClick={() => {
              expand(false)
              window.scrollTo(0, 0)
            }}
          >
            <Logo />
          </a>
          <nav
            className={menu ? 'shown' : ''}
            id="home-links"
            aria-label="Main"
          >
            <button data-route="walk" onClick={() => scroll('steps')}>
              How it works
            </button>
            <button data-route="uses" onClick={() => scroll('uses')}>
              Use cases
            </button>
            <button data-route="faq" onClick={() => scroll('questions')}>
              FAQ
            </button>
            {hosted ? (
              <a href="/sandbox">
                Sandbox <ArrowUpRight />
              </a>
            ) : (
              <button onClick={records}>
                Sandbox <ArrowUpRight />
              </button>
            )}
          </nav>
          <a
            className="signin"
            href={
              offline ? '#create' : (hosted ? '/sandbox' : '') + '#overview'
            }
            data-route="orders"
          >
            {offline ? 'Seller demo' : 'Seller orders'}
          </a>
          <a
            className="solid"
            href={offline ? '#create' : (hosted ? '/sandbox' : '') + '#setup'}
          >
            Get started <ArrowUpRight />
          </a>
          <button
            className="navToggle"
            data-route="menu"
            aria-controls="home-links"
            aria-expanded={menu}
            aria-label={menu ? 'Close menu' : 'Open menu'}
            onClick={() => expand(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <section className="frame lead">
          <div>
            <h1>
              One order.
              <br />
              <i>Everyone</i> pays.
            </h1>
            <p>
              Send one link. Friends pay their shares from separate wallets. You
              receive the full amount in USDC.
            </p>
            <div className="heroActions">
              <a
                className="solid"
                data-route="sell"
                href={hosted ? '/sandbox#create' : '#create'}
              >
                Create a payment link <ArrowUpRight />
              </a>
              <button data-route="demo" onClick={() => start(2)}>
                <Play /> Walk through a sale
              </button>
            </div>
            <small>
              {offline ? 'Practice mode' : 'Stellar Testnet'} · No real funds
            </small>
          </div>
          <div
            className="papers"
            role="img"
            aria-label="Example receipt. Ada, Tobi and Zainab each paid 100 USDC for a 300 USDC stay."
          >
            {[0, 1].map((n) => (
              <div className="foil" key={n}>
                <svg
                  viewBox="0 0 160 280"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth=".55"
                  aria-hidden="true"
                >
                  {Array.from({ length: 48 }, (_, i) => (
                    <ellipse
                      key={i}
                      cx="80"
                      cy="140"
                      rx={40 + i * 0.75}
                      ry="121"
                      transform={'rotate(' + (i * 2 - 40) + ' 80 140)'}
                    />
                  ))}
                </svg>
                <div className="bars" />
              </div>
            ))}
            <div className="slip">
              <Mark />
              <strong>Weekend in Lagos</strong>
              <span>Coastline Stays</span>
              <div>
                {['Ada', 'Tobi', 'Zainab'].map((n) => (
                  <div key={n}>
                    {n}
                    <span>100 USDC</span>
                  </div>
                ))}
              </div>
              <b>
                Total <span>300 USDC</span>
              </b>
              <em>
                PAID <Check />
              </em>
              <div className="bars" />
            </div>
          </div>
        </section>
        <section id="steps">
          <div className="frame thirds">
            <article>
              <Link2 />
              <h2>Send one link</h2>
              <p>Set the total and send one checkout link to your buyer.</p>
            </article>
            <article>
              <UsersRound />
              <h2>Let friends split</h2>
              <p>
                Your buyer can pay alone or invite friends to pay in USDC or
                XLM.
              </p>
            </article>
            <article>
              <ReceiptText />
              <h2>Get paid</h2>
              <p>
                Everyone signs together. Once confirmed, you receive one
                complete payment.
              </p>
            </article>
          </div>
        </section>
        <section className="frame ideas" id="uses">
          <h2>Made for group bookings</h2>
          <div className="thirds">
            {['Group stays', 'Events', 'Shared dining'].map((name, i) => (
              <button
                key={name}
                onClick={() => {
                  setAmount(['300', '120', '90'][i])
                  change([3, 4, 5][i])
                  document.getElementById('splitAmount')?.focus()
                }}
              >
                <span className="photo" />
                {name} <ArrowUpRight />
              </button>
            ))}
          </div>
        </section>
        <section className="calc">
          <div className="frame">
            <div>
              <h2>Try a split</h2>
              <div className="knobs">
                <label>
                  <input
                    id="splitAmount"
                    aria-label="Total in USDC"
                    inputMode="decimal"
                    value={amount}
                    maxLength={20}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                  USDC
                </label>
                <div>
                  <button
                    aria-label="Remove a person"
                    disabled={count === 2}
                    onClick={() => change(count - 1)}
                  >
                    <Minus />
                  </button>
                  {count} people
                  <button
                    aria-label="Add a person"
                    disabled={count === 5}
                    onClick={() => change(count + 1)}
                  >
                    <Plus />
                  </button>
                </div>
              </div>
            </div>
            <output aria-live="polite">
              {shares.length ? (
                <>
                  <span>
                    {shares.map((x, i) => (
                      <b key={i}>{x} USDC</b>
                    ))}
                  </span>
                  <strong>You receive {money(amount)} USDC</strong>
                </>
              ) : (
                'Enter a positive amount for all shares.'
              )}
            </output>
          </div>
        </section>
        <section id="questions" className="frame answers">
          <h2>Before you start</h2>
          <div>
            {questions.map(([title, body]) => (
              <details key={title}>
                <summary>
                  {title}
                  <ChevronDown />
                </summary>
                <p>{body}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="outro">
          <div className="frame">
            <h2>
              Ready for your <i>first order?</i>
            </h2>
            <a href={hosted ? '/sandbox#create' : '#create'} className="solid">
              Create a payment link <ArrowUpRight />
            </a>
          </div>
        </section>
      </main>
      <footer className="frame">
        <a href="#home">
          <Logo />
        </a>
        <a href="#buyer" data-route="buyer">
          Try the buyer demo
        </a>
        {hosted ? (
          <a href="/mainnet">Mainnet · Closed</a>
        ) : (
          <button onClick={records}>Testnet examples</button>
        )}
        <a
          data-route="footer"
          href={offline ? '#create' : (hosted ? '/sandbox' : '') + '#history'}
        >
          {offline ? 'Seller demo' : 'Seller orders'} <ArrowUpRight />
        </a>
      </footer>
      {receipt && (
        <Dialog title="Sandbox" close={() => inspect(false)}>
          <p>
            Explore checkout without real funds. Practice on one device or use
            separate wallets on Stellar Testnet.
          </p>
          <a className="primary" href={hosted ? '/sandbox#create' : '#create'}>
            {offline ? 'Create a practice order' : 'Create a testnet order'}
          </a>
          <button className="sub" onClick={() => start(2)}>
            Practice without a wallet
          </button>
          <a className="text violet" href="#buyer">
            Try the buyer demo →
          </a>
          <details>
            <summary>Testnet examples</summary>
            <Records />
          </details>
        </Dialog>
      )}
    </div>
  )
}
