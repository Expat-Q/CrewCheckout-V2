import { ArrowRight, Play, Wallet } from 'lucide-react'
import { Logo, Records } from './ui'
import './sandbox.css'

export function SandboxHome() {
  return (
    <div className="lab">
      <header>
        <a href="/">
          <Logo />
        </a>
        <div className="labNav">
          <a href="/start">Choose mode</a>
          <a href="/developers">Developers</a>
          <a href="#tickets">Sell tickets</a>
          <a href="#splits">My splits</a>
          <a href="#activity">My activity</a>
          <a href="/mainnet">Mainnet</a>
        </div>
      </header>
      <main>
        <small>Stellar Testnet · No real funds</small>
        <h1>Try CrewCheckout</h1>
        <p>Choose a walkthrough or bring your own test wallets.</p>
        <div className="labChoices">
          <section>
            <Wallet aria-hidden="true" />
            <h2>Split with friends</h2>
            <p>
              Pay a recipient together or collect contributions in your own
              wallet.
            </p>
            <a className="primary" href="#split">
              Split a payment <ArrowRight />
            </a>
          </section>
          <section>
            <Play aria-hidden="true" />
            <h2>Practice without a wallet</h2>
            <p>
              Play the seller and both buyers on one device. No transaction is
              submitted.
            </p>
            <a className="primary" href="#demo/2">
              Try demo <ArrowRight />
            </a>
            <a href="#buyer">Open a sample invitation →</a>
          </section>
          <section>
            <Wallet aria-hidden="true" />
            <h2>Accept payments</h2>
            <p>
              Use Varial on Stellar Testnet. Each buyer needs a separate wallet
              to join and sign.
            </p>
            <a className="primary" href="#setup">
              Set up a test payment link <ArrowRight />
            </a>
            <a href="#overview">Manage payments →</a>
          </section>
        </div>
        <details>
          <summary>View recorded testnet transactions</summary>
          <Records />
        </details>
      </main>
    </div>
  )
}
