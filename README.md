# CrewCheckout

### One order. Everyone pays.

*Split the payment before anyone pays upfront.*

CrewCheckout is a non-custodial group checkout platform built on Stellar. A merchant sends one payment link, up to five friends split the total from separate wallets using supported Stellar assets, and the merchant receives one complete USDC settlement in a single atomic transaction.

[Live App](https://crew-checkout.vercel.app) · [Try Wallet-Free Demo](https://crew-checkout.vercel.app/#demo/2) · [Watch Demo Video](https://x.com/crewcheckout/status/2137673386616603045?s=20) · [X (@crewcheckout)](https://x.com/crewcheckout) · [Verify Stellar Testnet Tx](https://stellar.expert/explorer/testnet/tx/182f8315e4edb3324421146ab8c7b0009da34efbdc8ed6238e52366161ce85d0)

![CrewCheckout Landing Page — Weekend in Lagos 300 USDC Split](docs/screenshots/landing-hero.png)

---

## The Story

**Nobody should have to pay for an entire group just because checkout only accepts one payer.**

You're planning a weekend in Lagos with two friends.

The apartment costs $300. Everyone has agreed to contribute $100. You have your $100. Your friends have theirs. Everyone is ready to pay. The host needs the full $300 to confirm the reservation.

So why does someone still need to have $300 in their wallet?

Someone ends up collecting everyone's money, covering the gap, or paying upfront and spending the next week chasing reimbursements.

**Now imagine you're the apartment owner.**

Two guests send their $100 transfers. The third hasn't paid. Do you confirm the booking? Hold the calendar and turn away other guests? Refund the first two people manually? What started as a simple reservation has turned into a payment reconciliation headache.

---

## The Problem

Checkout was built for individuals, not groups. When several people buy something together, three friction points show up immediately:

1. **Someone has to front the full bill.** One buyer absorbs the upfront cost, carries the cash-flow burden, and chases friends afterward.
2. **Merchants face partial, incomplete transfers.** Accepting separate payments leaves sellers stuck with half-paid bookings and manual refund overhead.
3. **Friends hold different digital assets.** Asking every participant to leave checkout, manually swap tokens on an exchange, and return before a booking expires causes groups to stall or abandon the purchase.

---

## Introducing CrewCheckout

**Most bill-splitting apps help you recover money you've already spent. CrewCheckout lets you split the payment before anyone spends it.**

- A **merchant** creates one order in USDC and shares a single private checkout link.
- A **group leader** opens the link, chooses to pay alone or split the cost across 2–5 people (equal or custom shares), and sends each friend their own private invitation.
- Each **participant** opens their link, reviews the merchant and their exact share, selects a supported Stellar asset with available liquidity, and joins.
- Once everyone is ready, every participant approves the same frozen Stellar transaction. When all signatures are collected and the network confirms the transaction, the merchant receives the full USDC total.

If a participant declines to sign, lacks funds, or the deadline passes, no payment contributions settle—although Stellar network fees may still apply if a submitted transaction fails on-ledger. Merchants remain responsible for inventory, delivery, cancellations, and refunds; CrewCheckout verifies settlement and tracks delivery handoff without holding funds or automatically reserving external inventory.

### How CrewCheckout Compares

Expense trackers (such as Splitwise) settle balances *after* one person pays. Individual payment links split orders into separate transfers that can leave a merchant half-paid. Pooled split wallets require an intermediary collection account. CrewCheckout coordinates direct, multi-source atomic settlement on Stellar:

| Capability | Traditional reimbursement | Separate transfers | CrewCheckout |
| --- | --- | --- | --- |
| Group contributes before checkout | Usually no | Possible | Yes |
| Someone must front the entire purchase | Usually | No | No |
| Merchant receives one complete settlement | Yes | No | Yes |
| Merchant reconciles multiple payments | No | Yes | No |
| Contributions settle together | No | No | Yes |
| Different supported assets | Depends | Depends | Yes |
| Automatic prevention of partial group settlement | No | No | Yes |

---

## See It Working

You can experience CrewCheckout without installing a wallet, creating an account, or cloning the repository.

[![Watch the CrewCheckout Walkthrough Video](docs/screenshots/interactive-demo.png)](https://x.com/crewcheckout/status/2137673386616603045?s=20)
*Click the preview above to watch the walkthrough video on X.*

- **[Try the Wallet-Free Interactive Demo](https://crew-checkout.vercel.app/#demo/2):** Walk through all four stages—**Order → Join → Sign → Paid**—switching between Merchant, Group Leader, and both Payers on one screen with simulated balances.
- **[Open the Stellar Testnet Sandbox](https://crew-checkout.vercel.app/sandbox):** Create a live Testnet order using free test XLM and test USDC (assets with no real monetary value) via a Passkey wallet or the Varial browser extension.

---

## Proof That It Works

CrewCheckout's settlement logic has been verified directly on **Stellar Testnet** (recorded test transactions, not production mainnet payments).

### Two wallets. Two assets. One payment.

| Participant | Payment |
| --- | ---: |
| Ada | 4 test USDC |
| Tobi | 3.7937724 test XLM → 6 test USDC *(4 XLM limit)* |
| **Merchant receives** | **10 test USDC** |

- **Verified Testnet Settlement (Ledger `6,494,720`, Fee `200 stroops`):**  
  [`182f8315e4edb3324421146ab8c7b0009da34efbdc8ed6238e52366161ce85d0`](https://stellar.expert/explorer/testnet/tx/182f8315e4edb3324421146ab8c7b0009da34efbdc8ed6238e52366161ce85d0)
- **Archived Mixed-Asset Settlement (Ledger `6,399,099`, locally verifiable via `node scripts/proof.mjs --live`):**  
  [`c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4`](https://stellar.expert/explorer/testnet/tx/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4) — Ada paid 4 test USDC; Tobi spent 2.8825897 test XLM for 6 test USDC.
- **Verified Atomic Failure Rollback (`op_over_sendmax`):**  
  [`6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0`](https://stellar.expert/explorer/testnet/tx/6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0) — When one participant's conversion exceeded their approved `sendMax` ceiling, the entire transaction rolled back atomically: the merchant received `0` and the first buyer kept their full balance. Only the Stellar network fee applied.

---

## How It Works

Every role sees only the controls and information needed for its step. **Joining** proves wallet ownership and reserves your spot in the split—no funds move. **Signing** authorizes the frozen Stellar transaction once everyone has joined.

### 1. Merchant
1. Connect Varial or create a Passkey wallet.
2. Enter what you are selling, the USDC total, and the expiry window.
3. Generate and share one private checkout link with your customer.
4. Wait for verified on-chain settlement, then record delivery.

### 2. Group Leader
1. Open the merchant's link and choose **Pay in full** or **Split with friends**.
2. Assign equal or custom shares (2–5 people) and indicate whether you are paying too.
3. Share each friend's individual private link or QR code.
4. Once everyone has joined, click **Start signing** (available directly on your payment screen if you are also paying).

![Group Leader Split & Private Invitations](docs/screenshots/group-split-invites.png)

### 3. Participant
1. Open your private invitation and review the merchant, order total, and your share.
2. Choose a supported payment asset (USDC, XLM, or another supported Stellar asset with available liquidity) and set your spending limit if converting.
3. Connect your wallet and **Join checkout** (no funds move yet).
4. When signing opens, review the exact transaction details, approve with your wallet, and receive your personal receipt.

![Participant Checkout Paying in XLM](docs/screenshots/participant-checkout-xlm.png)

![Ready for Signatures — Start Signing](docs/screenshots/group-ready-to-sign.png)

![Merchant Payment Received & Delivery Control](docs/screenshots/merchant-payment-received.png)

![Buyer Payment Confirmed & Receipt](docs/screenshots/buyer-receipt-confirmed.png)

---

## Real-World Use Cases

CrewCheckout is best suited for coordinated purchases where a group agrees on a booking together and a merchant needs one complete settlement. *(These are target commercial use cases, not existing merchant integrations.)*

| Use Case | Example |
| --- | --- |
| **Shortlet apartments** | Three friends splitting a $300 weekend stay before confirmation |
| **Group travel** | Friends contributing toward a shared tour or holiday package |
| **Event ticketing** | A group booking VIP tables or multi-ticket passes together |
| **Group purchases** | Multiple contributors buying a shared high-ticket item |
| **Service bookings** | A team or family paying together for a shared experience |
| **Restaurants** | Wallet-ready groups settling a shared pre-booked dining bill |

---

## Why Stellar?

**CrewCheckout uses Stellar's native transaction capabilities to coordinate multiple independent contributions without requiring a temporary collection wallet or deployed smart contracts.**

Instead of deploying custom escrow contracts on Soroban, CrewCheckout builds one classic Stellar transaction containing 1 to 5 operations—each with its own independent source account:

- **Independent wallet authorization:** Ada, Tobi, and Zainab each sign the exact same frozen transaction hash from their own wallets. No signer can alter another person's amount or recipient.
- **Atomic execution:** All operations succeed together or fail together in one ledger transaction.
- **Native asset conversion (`pathPaymentStrictReceive`):** Stellar's built-in decentralized exchange converts XLM or other supported Stellar assets into exact USDC at settlement, bounded by each payer's `sendMax` spending limit.
- **Bounded fees & time windows:** Transactions enforce strict `timeBounds` (up to 5 minutes once signing starts), dynamic fee checks, and independent receipt verification via **Stellar Horizon**.

![Built on Stellar — Atomic Multi-Wallet Settlement](docs/screenshots/landing-stellar.png)

```mermaid
flowchart LR
  A["Ada (Wallet 1)<br/>Op 1: 100 USDC payment"] --> TX["One Classic Stellar Transaction<br/>(Frozen XDR · 3 Independent Signatures)"]
  B["Tobi (Wallet 2)<br/>Op 2: XLM → 100 USDC<br/>(pathPaymentStrictReceive + sendMax)"] --> TX
  C["Zainab (Wallet 3)<br/>Op 3: Supported Asset → 100 USDC<br/>(pathPaymentStrictReceive + sendMax)"] --> TX
  TX -->|"Atomic Ledger Execution"| M["Merchant Wallet<br/>Receives 300 USDC"]
```

---

## Designed for Everyday Users

Every feature is built around a specific point of friction in group payments, designed to make checkout achievable within two minutes once wallets are ready:

- **Your friends shouldn't have to install an extension just to get started.** Browser extensions and seed phrases are a common source of onboarding friction. Built-in **Passkey wallets** let users on compatible devices create a non-custodial Stellar wallet in one tap, check balances, send withdrawals, and export their `S...` secret key anytime via the `#wallet` page—alongside full **Varial** desktop extension support.
- **Your friends shouldn't have to manually swap tokens before joining.** Payers can select USDC, XLM, or other supported Stellar assets that have live conversion liquidity, see an upfront quote with a configurable `sendMax` buffer, and settle directly into USDC for the merchant.
- **Nobody should have to guess what to do next.** Private invitations route each participant straight to their share without role-selection menus. A paying group leader can start signing directly from their own payment screen once everyone joins.
- **Merchants need clear books, not raw blockchain hashes.** The merchant workspace provides server-computed confirmed USDC totals across all orders, delivery tracking, order search/archival/renewal, and a separate `#activity` view where buyers can verify their receipts.

![Wallet Onboarding — Passkey & Varial](docs/screenshots/wallet-onboarding-mainnet.png)

---

## Architecture and Trust Model

CrewCheckout separates **off-chain coordination** from **on-chain settlement**:

- **What users control:** Private keys, wallet approvals, spending limits (`sendMax`), and transaction signatures. CrewCheckout never holds funds or private keys.
- **What CrewCheckout coordinates:** Order terms, private invitation links, wallet ownership challenges, signature collection, Horizon submission, durable reconciliation, and merchant delivery records.

```mermaid
flowchart TD
  U["Merchant, Group Leader & Payers<br/>(Next.js App · Passkey or Varial)"] --> API["Next.js API Layer<br/>(/api/crew, /setup, /readiness, /quote, /wallet-assets, /withdraw)"]
  API --> ENG["Gateway & Order Engine<br/>(service/gateway.mjs · service/store.mjs · service/stellar.mjs)"]
  ENG --> DB[("Persistence<br/>SQLite (local) · Neon PostgreSQL · Cloudflare D1")]
  ENG --> HORIZON["Stellar Horizon<br/>(Submission & Authoritative Receipt Verification)"]
  CRON["Background Recovery<br/>(Node Supervisor · /api/cron · Worker Scheduled)"] --> ENG
```

Deep-dive technical documentation (including WebAuthn PRF/HKDF derivation, schema design, and threat model):
- [Architecture & Trust Boundaries](docs/ARCHITECTURE.md)
- [Security Controls](docs/SECURITY.md)
- [Vercel + Neon Deployment Guide](docs/VERCEL.md)

---

## Reliability and Security

CrewCheckout implements and tests specific safeguards across its payment lifecycle *(note: these are implemented engineering safeguards, not an independent third-party security audit)*:

- **Durable pre-submission claims:** Before broadcasting to Horizon, the service persists a `pending` claim and clears raw signatures so crashes or timeouts never cause duplicate submissions.
- **Authoritative Horizon verification:** Delivery stays blocked until Horizon confirms ledger inclusion, exact recipient, settlement asset, and amounts.
- **Strict deadline enforcement:** Joining closes 90 seconds before order expiry (re-checked after async wallet readiness calls) so no participant can join after signing has become impossible.
- **Sequence-drift recovery:** If an unrelated transaction consumes the fee payer's sequence number during signing, reconciliation verifies the superseding ledger transaction before safely releasing the source wallet lock; otherwise it fails closed.
- **Wallet & Passkey protections:** Actions require signed single-use wallet challenges bound to origin, network, and intent. Passkey wallets require fresh biometric/PIN confirmation before signing any on-chain transaction and auto-lock after 15 minutes of inactivity.

---

## Current Status

**This version is Testnet-only.** Mainnet routes and submissions remain locked even with a stale live flag. Use the Testnet Sandbox (`/sandbox`) or the wallet-free simulation (`/#demo/2`).

### Add CrewCheckout to a store

Open `/developers` on your deployment. To sell event tickets from a static site, paste a public event URL into the button generator. For a custom cart, download [the Node.js SDK](public/sdk/crewcheckout.mjs) and optional [TypeScript declarations](public/sdk/crewcheckout.d.mts). No npm package installation is required.

1. In `/sandbox#developer`, verify the receiving wallet and generate a seven-day Testnet key. Keep it in the store's server environment as `CREW_TEST_KEY`. Set `CREW_ORIGIN` to your trusted CrewCheckout origin. Use HTTPS or localhost.
2. Create an order from your own server-side cart. Persist the returned ID, reference and decimal USDC total before redirecting the buyer to the private URL. Use the same reference and terms on a network retry. Never post the private URL as a public product link.

```js
import { createCrewCheckout } from './crewcheckout.mjs'
const crew = createCrewCheckout({
  origin: process.env.CREW_ORIGIN,
  apiKey: process.env.CREW_TEST_KEY,
})
const order = await crew.createCheckout({
  reference: 'LAG-1042', seller: 'Courtyard Live',
  title: 'Lagos weekend booking', total: '120.00', minutes: 30,
})
```

3. Call `crew.getPayment(savedOrder.reference)` on the server. Require `canFulfill` and match the saved ID and total. Enforce one delivery per order in your database. Recheck pending payments with backoff. Closed orders may have no checkout URL.
4. Rotate or revoke the key from the same wallet. Existing buyer links remain valid. Keys can only create checkouts and read SDK order status for that merchant. Payments, refunds, delivery and ticket admission still use the hosted wallet flow.

Authenticated merchant keys share their wallet’s allowance of 60 checkout creations and 240 status requests per minute. Space out polling across open orders and back off on HTTP 429. Each verified buyer can request 15 ticket holds per minute and each organizer can create 30 personal links per minute. Browser and system-wide safeguards may limit requests earlier.

The SDK calls `POST /api/v1/checkout` with `X-Crew-Key`. Payment status uses polling. There are no webhooks. Run `CHROME_PATH=/path/to/chromium node scripts/combined-testnet.mjs 3000 sdk` against a local sandbox to verify key issuance, order replay, split settlement, receipt and revocation.

### Event tickets

1. Open `/sandbox#tickets` with a Testnet receiving wallet. Add the organizer, venue, local start date and time, venue time zone, public contact and up to five ticket types (1–100 admissions each). Publish and share the **public event link**. Use **View my events** to retrieve it.
2. Buyers choose a type and verify their wallet to hold **one admission for 15 minutes**. Choose **Pay in full** or **Split with friends**. Splitting changes who pays, not how many people can enter. The hold moves no funds.
3. After payment, the checkout leader shows the order reference and private admission code. Reopen the event with the reserving wallet and choose **Find my tickets** to recover the checkout.
4. At entry, choose **Check in guests** on the event or open `/sandbox#checkin`. Paste the ticket reference, verify the organizer wallet and enter the buyer’s code. Admit one person only when the app confirms check-in. Reusing a code or presenting a fully refunded ticket fails.

Published listings are fixed. New holds close 15 minutes before the local event start or at the earlier deadline the organizer chooses. One buyer wallet may hold one active ticket per event. Open **Find my tickets** to recover an existing reservation. An expired, unpaid hold requires a new reservation. Unpaid, unsigned holds expire. Unresolved transactions keep their place until reconciliation. A settled ticket stays off sale even after a refund. No assigned seating or bundled ticket quantities are supported.

**Upgrade notes.** Apply `edge/drizzle/0003_ticket_inventory.sql` to existing Cloudflare D1 deployments before switching workers. SQLite and PostgreSQL install their indexes automatically. Older listings without a confirmed start time are closed to new reservations. Their receipts and check-ins remain available. When republishing, subtract existing commitments from the new capacity and share the new public URL.

Run the local Testnet browser command below with `ticket` for a split or `ticket-solo` for a single payer.

### Personal payment links

Open `/sandbox#split` and connect your Testnet wallet. Choose where the money goes.

- **Pay someone together** lets 2–5 people pay a third party directly. The organizer can take a share. Confirm the recipient’s Stellar address independently. The account must accept the full amount in test USDC without a memo.
- **Collect contributions** lets 1–5 other people pay the organizer’s wallet. The organizer cannot also be a payer.

Set equal or custom shares and send each person their own private invitation. Keep the organizer link private. Reopen **My splits** with the same wallet to resume. Once everyone joins, start signing. Each payer reviews the destination and signs the same transaction. Organizers can choose **Cancel split** from the checkout or **My splits** and sign with the original wallet. Existing signatures remain valid. Wait for reconciliation before creating a replacement if payment is still being checked. Personal payments have no in-app refund option.

For browser verification, append `personal` or `collection` to the Testnet command below. Each mode checks the recipient, payment amounts and receipt after reload.

### Combine assets and refund a merchant order

A payer can choose **Combine assets** with two or three spendable assets, review the exact limits and sign one shared payment transaction. Joining separately verifies wallet ownership. Conversion depends on available liquidity. Keep enough XLM for reserves and fees. A price increase above a limit stops the whole payment.

After confirmed settlement, the merchant can choose **Start refund**, review a full or partial USDC amount, then sign once. Refunds go to the original wallets in proportion to their remaining refundable shares. Each wallet needs an authorized test USDC trustline with space for its refund, including wallets that paid in XLM. Conversion back to the original payment asset is not included. If a refund is pending, wait for ledger verification before trying again.

To repeat the browser test, start a local sandbox with `CREW_ENVIRONMENT=sandbox`, `CREW_MAINNET_LIVE=0` and run `CHROME_PATH=/path/to/chromium node scripts/combined-testnet.mjs 3000`. It creates disposable Testnet accounts using Friendbot and drives separate browser sessions with SDK test signers. It checks the three payment operations, two proportional refunds and the merchant’s final status after refresh. It requires network access and an available XLM to USDC route.

| Feature | Implementation Status | Verification Status |
| --- | --- | --- |
| **Wallet-free demo (`/#demo/2`)** | Implemented (simulated) | Verified in browser (4-stage flow + receipts) |
| **Stellar Testnet Sandbox (`/sandbox`)** | Implemented | Verified on Stellar Testnet |
| **Multi-wallet atomic settlement** | Implemented (1–5 payers) | Verified on Stellar Testnet & automated tests |
| **Passkey wallets (`#wallet`)** | Implemented (WebAuthn PRF) | Unit-tested derivation & browser UI; physical-device matrix pending |
| **Varial extension integration** | Implemented (desktop) | Tested with SDK fixtures & local browser; physical multi-device trial pending |
| **Multi-asset conversion** | Implemented (`USDC`, `XLM`, supported assets with liquidity) | Verified on Testnet (`USDC + XLM → USDC`) & unit tests |
| **Universal Payment Routing (`Combine assets`)** | Implemented (2–3 assets/payer, slippage presets, partial-balance discovery) | Verified on Testnet (`bdaec9e7...`) & automated tests |
| **Smart Refunds (`Start refund`)** | Implemented (full & proportional partial USDC refunds) | Verified on Testnet (`e16600bd...`, `e4af3b8f...`) & automated tests |
| **Merchant dashboard & summary** | Implemented (confirmed USDC summary & history pagination) | Verified via automated tests |
| **Payment & sequence-drift recovery** | Implemented (Node supervisor, `/api/cron`, Cloudflare Worker) | Verified via `tests/*.test.mjs` & `npm run test:edge` |
| **Physical-device cross-wallet checkout** | Pending | Not yet verified across independent physical mobile/desktop devices |
| **Stellar Mainnet (`/mainnet`)** | **Disabled in this release** | Official Circle USDC & dynamic `/fee_stats` configured; independent security review & physical multi-device rehearsal still pending |

---

## Getting Started

### Requirements
- **Node.js `>= 24.2.0`** and **npm `>= 11`**
- Zero secrets or external databases required for local Testnet development (uses local SQLite by default).

### Run Locally (Testnet Sandbox)

```bash
npm ci
npm run dev
```

Open **`http://localhost:3000`** — click **Try demo** for the wallet-free walkthrough, or visit **`http://localhost:3000/sandbox`** to test with Stellar Testnet wallets.

<details>
<summary><strong>Environment Variables, Tests & Production Build Commands</strong></summary>

#### Environment Variables (Optional locally; copy `.env.example` for hosted setups)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Local HTTP port |
| `CREW_ENVIRONMENT` | `sandbox` | Hosted deployment role (`sandbox`, `mainnet`, or `dual`) |
| `CREW_MAINNET_LIVE` | `0` | Keep disabled. Setting this flag cannot activate this release. |
| `DATABASE_URL` | *(SQLite)* | Neon PostgreSQL connection string for hosted deployments |
| `CREW_ORDER_KEY` | *(dev key)* | 64-char hex installation key for order tokens & DB binding |
| `CRON_SECRET` | *(unset)* | Bearer token for `/api/cron` reconciliation |

#### Run Verification & Automated Tests

```bash
# TypeScript type check
npx tsc --noEmit

# Full unit & integration test suite (macOS / Linux)
node --test tests/*.test.mjs wallet/*.test.mjs

# Full unit & integration test suite (Windows PowerShell)
node --test (Get-ChildItem tests\*.test.mjs, wallet\*.test.mjs | ForEach-Object { $_.FullName })

# Cloudflare Worker build & checkout regression suite
npm run test:edge

# Verify archived Stellar Testnet proofs against live Horizon
node scripts/proof.mjs --live

# Production build & local pilot with background reconciliation supervisor
npm run build && npm run pilot
```

</details>

---

## Roadmap and Vision

*Checkout was built for individuals. We're rebuilding it for groups.*

CrewCheckout starts as a hosted group payment link and evolves into drop-in group checkout infrastructure that merchants can embed into existing booking and commerce flows. Planned future work includes:

- **Merchant APIs & Checkout SDK** for embedding group checkout directly into booking sites.
- **Payment webhooks & notifications** so merchants are alerted immediately upon confirmed settlement or expiry.
- **Additional Stellar wallet integrations** (e.g., Freighter, Lobstr) alongside Passkeys and Varial.
- **Merchant reporting & accounting exports** (CSV summaries and downloadable tax-ready receipts).
- **Expanded mobile checkout & sponsored reserve onboarding** to remove the initial XLM activation step for new Passkey merchants.
- **Independent security review & physical-device pilot** prior to any Mainnet activation.

> **People already buy things together. It's time they could check out together.**
