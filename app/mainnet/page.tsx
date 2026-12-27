import { canUseTestnet, sandboxUrl } from '../../service/deployment.mjs'
import './locked.css'

export const dynamic = 'force-dynamic'

export default function Mainnet() {
  const destination = canUseTestnet() ? '/sandbox' : sandboxUrl()
  return (
    <main className="locked">
      <span>CrewCheckout · Mainnet</span>
      <h1>Live payments are closed.</h1>
      <p>
        This environment cannot connect wallets, create orders or move funds.
      </p>
      {destination && (
        <a className="primary" href={destination} referrerPolicy="no-referrer">
          Open the testnet sandbox ↗
        </a>
      )}
      <p>Test orders and private invitations stay in the sandbox.</p>
    </main>
  )
}
