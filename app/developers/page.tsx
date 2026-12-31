'use client'
import { useState, useEffect } from 'react'
import { ArrowUpRight, Code2, Ticket } from 'lucide-react'
import { Logo, CopyButton } from '../ui'
import './guide.css'

function Sample({ code, name }: { code: string; name: string }) {
  return (
    <div className="devCode">
      <div>
        <span>{name}</span>
        <CopyButton value={code} label="Copy code" />
      </div>
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
    </div>
  )
}
export default function Developers() {
  const [origin, set] = useState(''),
    [url, edit] = useState('')
  useEffect(() => {
    set(location.origin)
  }, [])
  const id = url.trim().match(/#event\/([\w-]{32})$/)?.[1]
  const valid = id && url.trim() === origin + '/sandbox#event/' + id
  const snippet = `import { createCrewCheckout } from './crewcheckout.mjs'

const crew = createCrewCheckout({
  origin: '${origin}',
  apiKey: process.env.CREW_TEST_KEY
})

// Use the price and reference from your database.
const order = await crew.createCheckout({
  reference: 'LAG-1042',
  seller: 'Courtyard Live',
  title: 'Lagos weekend booking',
  total: '120.00',
  minutes: 30
})`
  const verify = `const payment = await crew.getPayment('LAG-1042')
if (payment.canFulfill &&
    payment.id === savedOrder.checkoutId &&
    payment.total === savedOrder.total) {
  await fulfillOnce(savedOrder.id, payment.hash)
}`
  return (
    <div className="devGuide">
      <header>
        <a href="/">
          <Logo />
        </a>
        <a href="/sandbox">
          Testnet sandbox <ArrowUpRight size={16} />
        </a>
      </header>
      <main>
        <div className="devHero">
          <span>Developer guide · Stellar Testnet</span>
          <h1>Let customers pay together.</h1>
          <p>
            Send buyers to one hosted checkout. They choose whether to pay in
            full or split the total across up to five wallets.
          </p>
        </div>
        <div className="devChoices">
          <a href="#server">
            <Code2 />
            <strong>Connect a store</strong>
            <span>Create orders from your backend and verify payment.</span>
          </a>
          <a href="#events">
            <Ticket />
            <strong>Add a ticket button</strong>
            <span>
              Link a public event from your website. No server required.
            </span>
          </a>
        </div>
        <section id="server">
          <h2>Connect a store</h2>
          <h3>1. Set up your server</h3>
          <p>
            Use Node.js 22 or later. Save the SDK beside your server code.
            TypeScript users can put the declarations in the same folder.
          </p>
          <div className="devLinks">
            <a href="/sdk/crewcheckout.mjs" download>
              Download SDK
            </a>
            <a href="/sdk/crewcheckout.d.mts" download>
              Type definitions
            </a>
            <a href="/sandbox#developer">Manage API key ↗</a>
          </div>
          <p>
            Verify your receiving wallet and set <code>CREW_TEST_KEY</code> in
            your server environment. The key expires after seven days.
            Generating another key replaces it immediately. Keep it out of
            browser bundles, source control and logs.
          </p>
          <h3>2. Create a checkout</h3>
          <p>
            Call this from an authenticated server handler. Give each purchase a
            unique reference. Retrying with the same reference and terms returns
            the same order. Changed terms return a conflict.
          </p>
          <Sample code={snippet} name="checkout.mjs" />
          <p>
            Save <code>order.id</code>, reference and decimal total with the
            purchase. If <code>order.url</code> exists, redirect only that buyer
            to it. This private link controls invitations. For a closed order,
            check its status before offering a new checkout.
          </p>
          <h3>3. Verify before delivery</h3>
          <p>
            Read the saved order on your server. Poll every 15 seconds while
            waiting, with backoff on failures. A redirect or screenshot cannot
            confirm payment.
          </p>
          <Sample code={verify} name="Server verification example" />
          <p>
            Implement <code>fulfillOnce</code> in your store with a unique
            database record per order. Stop polling on settlement or a final
            failure. A pending transaction may still settle after the checkout
            timer ends.
          </p>
          <details>
            <summary>Payment states and errors</summary>
            <p>
              <b>allocating, open, signing</b> · Waiting for buyers.{' '}
              <b>pending</b> · Wait for ledger verification. <b>settled</b> ·
              Check <code>canFulfill</code>, which excludes refunded orders,
              refunds in progress and recorded deliveries.{' '}
              <b>failed, unpaid, expired, cancelled</b> · Do not deliver.
            </p>
            <p>
              Totals are positive USDC strings with up to seven decimal places.
              Expiry is 2–1440 minutes. References are case-insensitive, up to
              64 characters, beginning with a letter or digit. Dots, underscores
              and hyphens are allowed.
            </p>
            <p>
              401 · Check the key and allowed fields. 404 · Check the SDK
              reference and wallet. 409 · Check the original terms. 429 · Wait
              for <code>retryAfter</code> seconds. On a timeout, reuse the
              original reference.
            </p>
          </details>
        </section>
        <section id="events">
          <h2>Add a ticket button</h2>
          <p>
            <a href="/sandbox#tickets">Publish an event</a>, then paste its
            public event link here. Private checkout and invitation links are
            rejected.
          </p>
          <label>
            Public event link
            <input
              type="url"
              value={url}
              placeholder={origin + '/sandbox#event/…'}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {valid ? (
            <>
              <Sample
                name="HTML"
                code={
                  '<a href="' +
                  url.trim() +
                  '" rel="noreferrer">Buy tickets</a>'
                }
              />
              <a
                href={url.trim()}
                className="devPreview"
                target="_blank"
                rel="noreferrer"
              >
                Preview ticket page ↗
              </a>
            </>
          ) : (
            url && (
              <p role="alert">
                Use the public event link from this CrewCheckout sandbox.
              </p>
            )
          )}
        </section>
      </main>
    </div>
  )
}
