import { ArrowRight, FlaskConical, ShieldCheck, Play } from 'lucide-react'
import {
  canUseMainnet,
  canUseTestnet,
  mainnetUrl,
  sandboxUrl,
} from '../../service/deployment.mjs'
import { Logo } from '../ui'
import './start.css'

export const dynamic = 'force-dynamic'

export default function StartPage() {
  const mainnetLive = canUseMainnet()
  const mainnetHref = mainnetLive ? '/mainnet' : mainnetUrl() || '/mainnet'
  const sandboxHref = canUseTestnet() ? '/sandbox' : sandboxUrl() || '/sandbox'

  return (
    <div className="startPage">
      <header className="startHeader">
        <a href="/" aria-label="CrewCheckout home">
          <Logo />
        </a>
        <nav aria-label="Onboarding navigation">
          <a href="/#steps">How it works</a>
          <a href="/#stellar">Why Stellar</a>
          <a href={sandboxHref}>Sandbox</a>
          <a href="/mainnet">Mainnet</a>
        </nav>
      </header>
      <main className="startMain">
        <span className="startEyebrow">Choose your environment</span>
        <h1>How would you like to start?</h1>
        <p className="startLead">
          Stellar Mainnet and Testnet Sandbox use separate wallets, USDC
          issuers, and databases so real funds and test funds never mix.
        </p>

        <div className="modeGrid">
          <section className="modeCard mainnetCard">
            <div className="modeTop">
              <ShieldCheck aria-hidden="true" />
              <span className={mainnetLive || mainnetUrl() ? 'pillLive' : 'pillLocked'}>
                {mainnetLive
                  ? 'Mainnet · Live USDC'
                  : mainnetUrl()
                    ? 'Mainnet · Ready on :3001'
                    : 'Mainnet · Pre-launch'}
              </span>
            </div>
            <h2>Stellar Mainnet</h2>
            <p>
              Accept real Circle USDC group payments on Stellar.
            </p>
            <div className="modeActions">
              <a className="primary" href={mainnetHref}>
                {mainnetLive || mainnetUrl() ? 'Open Mainnet' : 'Mainnet status'}{' '}
                <ArrowRight />
              </a>
            </div>
          </section>

          <section className="modeCard sandboxCard">
            <div className="modeTop">
              <FlaskConical aria-hidden="true" />
              <span className="pillSandbox">Testnet Sandbox · Free</span>
            </div>
            <h2>Testnet Sandbox</h2>
            <p>
              Try group checkouts with free test XLM and test USDC—no real money.
            </p>
            <div className="modeActions">
              <a className="primary" href={sandboxHref + '#setup'}>
                Continue to Testnet <ArrowRight />
              </a>
              <div className="modeSubLinks">
                <a href={sandboxHref + '#demo/2'}>
                  <Play aria-hidden="true" /> Try wallet-free demo
                </a>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
