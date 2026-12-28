import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react'
import {
  canUseMainnet,
  canUseTestnet,
  sandboxUrl,
} from '../../service/deployment.mjs'
import { publicNetwork } from '../../service/network.mjs'
import Checkout from '../checkout'
import { Logo } from '../ui'
import './locked.css'

export const dynamic = 'force-dynamic'

export default function Mainnet() {
  if (canUseMainnet())
    return (
      <Checkout
        hosted
        network={publicNetwork({ ...process.env, CREW_ENVIRONMENT: 'mainnet' })}
      />
    )
  const destination = canUseTestnet() ? '/sandbox' : sandboxUrl()
  return (
    <div className="lockedShell">
      <header className="lockedHeader">
        <a href="/" aria-label="CrewCheckout home">
          <Logo />
        </a>
        <nav aria-label="Mainnet navigation">
          <a href="/start">Choose mode</a>
          {destination && <a href={destination}>Open Sandbox</a>}
        </nav>
      </header>
      <main className="locked">
        <span className="lockedPill">
          <ShieldCheck aria-hidden="true" /> Stellar Mainnet · Pre-launch Lock
        </span>
        <h1>Live Mainnet payments are locked.</h1>
        <p>
          CrewCheckout Mainnet is configured for official Circle USDC on the
          Stellar Public Network and stays closed until go-live review is
          complete. No real funds can move on this route yet.
        </p>

        <section className="lockedChecklist" aria-label="Mainnet preparation">
          <h2>How to prepare your Mainnet wallet</h2>
          <ol>
            <li>
              Install <b>Varial</b> on desktop and switch to{' '}
              <b>Stellar Mainnet (Public)</b>.
            </li>
            <li>
              Hold at least <b>2 XLM</b> for the Stellar account reserve and
              dynamic network fees.
            </li>
            <li>
              Enable official Circle USDC (
              <code>GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN</code>
              ).
            </li>
          </ol>
        </section>

        <div className="lockedActions">
          {destination && (
            <a className="primary" href={destination} referrerPolicy="no-referrer">
              Practice in Testnet Sandbox <ArrowRight />
            </a>
          )}
          <a className="subLink" href="/start">
            <ArrowLeft /> Back to environment chooser
          </a>
        </div>
      </main>
    </div>
  )
}
