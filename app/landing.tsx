import { useState, useEffect } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Play,
  Plus,
  Minus,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react'
import { Logo, Pass, Records, Dialog } from './ui'
import { Valley } from './valley'
import { divide } from './core'

const questions = [
  [
    'When should we use a group checkout?',
    'Use it when the seller must sell the whole booking together and everyone has a wallet and can sign at the same time. Nobody has to pay upfront and chase reimbursements. For seats that can be sold individually, separate links let each buyer pay on their own schedule.',
  ],
  [
    'Who sends the invitations?',
    'The seller sends a private link to one customer. That customer can pay in full or split the bill. To split, add your name and each friend’s name. Choose Pay my share beside your name and send each friend their own invitation.',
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
}: {
  start: (count: number) => void
  offline: boolean
}) {
  const [count, change] = useState(2)
  const [receipt, inspect] = useState(false)
  const [menu, expand] = useState(false)
  const shares = (count === 2 ? ['4', '6'] : divide('10', count)).map(
    (amount, i) => ({
      amount,
      name: ['Ada', 'Tobi', 'Amara', 'Jay', 'Zainab'][i],
    }),
  )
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
        !['', '#home', '#steps', '#questions'].includes(location.hash)
      )
        return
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
      className="front"
      onClickCapture={markReturn}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && menu) {
          expand(false)
          document.querySelector<HTMLButtonElement>('.navToggle')?.focus()
        }
      }}
    >
      <header className="topline">
        <div className="wrap">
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
          <div
            className={'homeLinks' + (menu ? ' expanded' : '')}
            id="home-links"
            role="navigation"
            aria-label="Main"
          >
            <button data-route="walk" onClick={() => scroll('steps')}>
              How it works
            </button>
            <button onClick={records}>Testnet examples</button>
            <button data-route="faq" onClick={() => scroll('questions')}>
              FAQ
            </button>
          </div>
          <a
            className="launch"
            data-route="orders"
            href={offline ? '#create' : '#history'}
          >
            {offline ? 'Seller demo' : 'Seller orders'} <ArrowUpRight />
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
      <main className="homeBody">
        <section className="sky">
          <Valley />
          <div className="heroWords">
            <div className="stellarLabel">
              <span />
              Stellar Testnet{offline ? ' · Practice mode' : ''}
            </div>
            <h1>
              Pay together.
              <br />
              <span>Settle once.</span>
            </h1>
            <p>
              Send one payment link. Your buyer can pay in full or split the
              cost with friends. They pay in USDC or XLM from separate wallets.
              You receive the full amount in USDC or nothing.
            </p>
            <div className="heroButtons">
              <a className="primary" data-route="sell" href="#create">
                Create a payment link <ArrowRight />
              </a>
              <button
                className="practice"
                data-route="demo"
                onClick={() => start(2)}
              >
                <Play /> Walk through a sale
              </button>
            </div>
            <p className="inviteHint">
              Invited? Open your private link to see your share.{' '}
              <a data-route="buyer" href="#buyer">
                Try the buyer demo
              </a>
            </p>
          </div>
        </section>
        <section id="steps" className="walk wrap">
          <article>
            <div className="eyebrow">How it works</div>
            <h2>
              One booking.
              <br />
              Everyone chips in.
            </h2>
            <ol>
              <li>
                <b>The merchant sets the price</b>
                <p>
                  The seller sends the organizer one link for two tickets
                  costing 10 test USDC.
                </p>
              </li>
              <li>
                <b>The organizer assigns the shares</b>
                <p>
                  Ada takes 4 USDC. Tobi covers the other 6 in XLM and sets his
                  own spending limit. Each receives a private link.
                </p>
              </li>
              <li>
                <b>Each buyer joins, then signs</b>
                <p>
                  Joining reserves no funds. Once signing starts, each buyer has
                  up to five minutes to approve. A failed payment may still cost
                  a network fee.
                </p>
              </li>
            </ol>
            <button className="text violet" onClick={records}>
              Explore testnet examples <ArrowUpRight />
            </button>
          </article>
          <div className="trySplit">
            <div className="spread">
              <b>Try a split</b>
              <div className="people">
                <button
                  aria-label="Remove a person"
                  disabled={count === 2}
                  onClick={() => change(count - 1)}
                >
                  <Minus />
                </button>
                <span aria-live="polite">{count} people</span>
                <button
                  aria-label="Add a person"
                  disabled={count === 5}
                  onClick={() => change(count + 1)}
                >
                  <Plus />
                </button>
              </div>
            </div>
            <Pass
              title="Courtyard Sessions"
              shares={shares}
              time="30 minutes"
              total="10"
            />
            <button
              className="primary"
              data-route="group"
              onClick={() => start(count)}
            >
              Try this group <ArrowRight />
            </button>
          </div>
        </section>
        <section id="questions">
          <div className="wrap faq">
            <article>
              <div className="eyebrow">FAQ</div>
              <h2>Before you pay</h2>
            </article>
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
          </div>
        </section>
      </main>
      <footer className="wrap">
        <a href="#home" onClick={() => window.scrollTo(0, 0)}>
          <Logo />
        </a>
        <span>Stellar testnet · No real funds</span>
        <a
          className="text violet"
          data-route="footer"
          href={offline ? '#create' : '#history'}
        >
          {offline ? 'Seller demo' : 'Seller orders'} <ArrowUpRight />
        </a>
      </footer>
      {receipt && (
        <Dialog title="Testnet examples" close={() => inspect(false)}>
          <Records />
        </Dialog>
      )}
    </div>
  )
}
