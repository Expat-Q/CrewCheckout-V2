# CrewCheckout

### One checkout. Multiple wallets. One complete payment.

**Live App:** [crew-checkout.vercel.app](https://crew-checkout.vercel.app) · **X:** [@crewcheckout](https://x.com/crewcheckout) · **Demo Video:** [Watch on X](https://x.com/crewcheckout/status/2137673386616603045?s=20)

**CrewCheckout** is a non-custodial group payment platform built on **Stellar**. A merchant sends **one payment link**. Customers either pay in full or split the bill across up to five independent wallets—using **USDC, XLM, or any Stellar token they hold**—and the merchant receives **100% of the order in USDC inside a single atomic transaction**.

No one fronts the full cost. No one chases friends for reimbursements. No merchant ever gets stuck with a half-paid booking.

![CrewCheckout Landing Page](docs/screenshots/landing-hero.png)

---

## The Problem

Group purchases happen everywhere—three friends booking a weekend shortlet, a crew buying concert tickets, teammates splitting a travel reservation, or customers sharing a high-ticket service. Yet checkout is still built for a single payer:

1. **The Fronting Trap:** One friend pays the entire \$300 upfront and spends the next week chasing reimbursements and absorbing FX or conversion losses.
2. **The Half-Paid Booking Dilemma:** If a merchant accepts separate transfers from each person and two friends pay while the third disappears, the merchant is stuck holding inventory or issuing manual refunds.
3. **Crypto UX Friction:** Even when groups use crypto, forcing everyday merchants and friends to install browser extensions, write down seed phrases, pre-swap tokens on a DEX, and coordinate wallet addresses kills completion rates before checkout even starts.

---

## The Solution

**CrewCheckout turns a multi-person purchase into one all-or-nothing settlement decision.**

- A merchant enters what they are selling and the USDC total, then shares **one private checkout link**.
- The buyer chooses **Pay in full** or **Split with friends** (2–5 people, equal or custom shares) and shares each friend's private invitation link or QR code.
- Each friend connects a wallet, picks the Stellar asset they want to pay with, and signs **their exact share** of the same transaction.
- Stellar executes every debit and delivers **100% of the USDC total to the merchant in one atomic transaction**—or nothing moves at all.

![Choose Your Environment](docs/screenshots/network-chooser.png)

---

## Why Stellar? (Built for Atomic Group Settlement)

Most blockchains would force a product like this to deploy a custom escrow smart contract, pool user funds temporarily, and introduce contract custody risk and high gas fees.

**Stellar makes CrewCheckout possible at the protocol layer—with zero escrow and zero smart contracts:**

![Built on Stellar](docs/screenshots/landing-stellar.png)

| What Group Checkout Needs | How Stellar Enforces It Natively |
| --- | --- |
| **True non-custodial control** | Each operation in the transaction has its own independent source account. Every buyer signs only their own debit on one frozen transaction envelope. |
| **All-or-nothing settlement** | All 1–5 operations execute inside **one classic Stellar transaction**. If even one participant refuses to sign or lacks funds, the entire transaction fails atomically—nobody is left out of pocket. |
| **Pay in XLM or any token, settle in USDC** | Stellar's native **`pathPaymentStrictReceive`** uses the built-in DEX to convert a buyer's XLM or other held Stellar asset into the exact USDC share at settlement, protected by a strict `sendMax` spending ceiling. |
| **Instant, affordable finality** | Classic Stellar operations confirm in **~5 seconds** for fractions of a cent, with every receipt independently verifiable on **Stellar Horizon**. |
| **Global USDC & local rails** | Merchants settle directly in official **Circle USDC** on Stellar Mainnet and can connect to Stellar's global anchor ecosystem (such as MoneyGram Access and regional fiat rails) to cash out locally. |

```mermaid
flowchart LR
  M["Merchant<br/>(Passkey or Varial)"] -->|"1. Create link"| APP["CrewCheckout"]
  L["Group Leader"] -->|"2. Split & invite"| APP
  P["1-5 Payers<br/>(USDC, XLM, or held tokens)"] <-->|"3. Sign frozen XDR"| APP
  APP -->|"4. Submit 1 atomic tx"| STELLAR["Stellar Network<br/>(Mainnet or Testnet)"]
  STELLAR -->|"5. Verified USDC settlement"| M
```

---

## Why Every Feature Exists (Product & UX Philosophy)

Every screen in CrewCheckout was designed around one rule: **a non-technical user should understand and complete a payment in under two minutes without a tutorial.**

### 1. Intentionally Simple for Both Merchants and Buyers
We deliberately avoided enterprise dashboard bloat, multi-step registration forms, and confusing role-selection menus.
- **Merchants** don't need to understand Stellar architecture, XDR envelopes, or trustlines to get paid. They connect a wallet, enter the item and USDC amount, and share one link.
- **Buyers** enter directly from their private invitation link—never a generic dashboard—so the app already knows their role, their exact share, and the single next action required.

### 2. Why Passkey Embedded Wallets Exist (`#wallet`)
Installing a browser extension and backing up a 24-word recovery phrase is the #1 reason real-world merchants and first-time buyers abandon crypto checkout.
- **One-Tap Onboarding, Zero Custody:** Using **WebAuthn PRF + HKDF-SHA256**, CrewCheckout derives a deterministic Ed25519 Stellar `G...` keypair directly on the user's device. Private keys never touch our servers.
- **Same Wallet Across Devices:** Signing in with the same synced Passkey unlocks the exact same Stellar `G...` address on any device.
- **Full Control & Zero Lock-In:** Every Passkey user gets a dedicated **`#wallet`** page to inspect all token balances, copy/QR their address, send or withdraw (`USDC`, `XLM`, or any held token with an optional memo), view recent Horizon activity, and **export their `S...` secret key** to Varial or any external Stellar wallet at any time.
- **Varial Support Preserved:** Power users who already use the **Varial** browser extension can connect it side-by-side from the same onboarding card.

![Wallet Onboarding](docs/screenshots/wallet-onboarding-mainnet.png)

### 3. Why Universal Token-to-USDC Checkout Exists
Friends rarely all hold USDC in the exact amount needed. Forcing a buyer to leave checkout, visit a DEX, swap tokens, and come back breaks the group flow. With live quotes and `pathPaymentStrictReceive`, a buyer simply picks any supported asset in their wallet (e.g., XLM or EURC), sees their maximum spend upfront, and pays while the merchant still receives 100% USDC.

### 4. Why Mainnet, Testnet Sandbox & Demo Are Strictly Separated
- **Testnet Sandbox (`/sandbox`)** gives judges, developers, and first-time merchants a zero-risk environment with one-click Friendbot test XLM and test USDC.
- **Stellar Mainnet (`/mainnet`)** uses official Circle USDC (`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`), dynamic Horizon `/fee_stats`, separate storage, and an explicit `CREW_MAINNET_LIVE=1` launch guard so test funds and real funds can never mix.
- **Wallet-Free Interactive Demo (`/#demo/2`)** lets anyone walk through all four stages (**Order → Join → Sign → Paid**) in 60 seconds without connecting a wallet.

![Wallet-Free Interactive Demo](docs/screenshots/interactive-demo.png)

### 5. Why Crash-Safe Reconciliation & Buyer Activity Exist
Real payments cannot break if someone closes their browser or a network request times out. CrewCheckout records a **durable submission claim** before broadcasting and reconciles pending transactions directly against **Stellar Horizon** before unlocking merchant delivery. Both merchants (`#orders`) and buyers (`#activity`) can verify settlement receipts independently on-chain.

---

## How to Use CrewCheckout

You can test CrewCheckout on the **Live App** right away or run it locally on **Localhost**.

### Option A: Use the Live App

1. **90-Second Wallet-Free Demo (No Wallet Needed)**
   - Open the app and click **Try demo** (or visit `/#demo/2`).
   - Follow the guided 4-step walkthrough (**Order → Join → Sign → Paid**) to see the Merchant, Group Leader, and Participant screens in action with zero setup.
2. **Live Testnet Sandbox (Free Test Funds)**
   - Click **Get started** → choose **Testnet Sandbox** (`/sandbox`).
   - Create a **Passkey wallet** in one tap (or connect **Varial** on Stellar Testnet).
   - Open the **Wallet** tab (`#wallet`) and click **Get free test XLM** (Friendbot) followed by **Enable USDC**.
   - Create a payment link, split it, and settle a real Stellar Testnet transaction.
3. **Stellar Mainnet (Real Circle USDC)**
   - Click **Get started** → choose **Stellar Mainnet** (`/mainnet`).
   - Sign in with your **Passkey wallet** (or connect **Varial** on Stellar Mainnet).
   - Activate your Passkey wallet on Mainnet by sending **at least 1.5–2 XLM** to your `G...` address (via Copy or QR code on the `#wallet` page—covers Stellar's `1 XLM` base reserve, `0.5 XLM` USDC trustline reserve, and network fees), then click **Enable USDC**.

---

### Option B: Run on Localhost

#### Prerequisites
- **Node.js `>= 24.2.0`** and **npm `>= 11`**

#### 1. Install dependencies
```bash
npm ci
```

#### 2. Start the server
Run **Testnet Sandbox** (default—uses local SQLite, zero secrets required):
```bash
npm run dev
```

Or run **both Testnet Sandbox and Stellar Mainnet** together on port `3000`:
```bash
# macOS / Linux
CREW_MAINNET_LIVE=1 npm run dev

# Windows PowerShell
$env:CREW_MAINNET_LIVE = '1'; npm.cmd run dev -- -p 3000
```

#### 3. Open in your browser
- **Landing page:** `http://localhost:3000/`
- **Environment chooser:** `http://localhost:3000/start`
- **Testnet Sandbox:** `http://localhost:3000/sandbox`
- **Stellar Mainnet:** `http://localhost:3000/mainnet`
- **Wallet-free demo:** `http://localhost:3000/#demo/2`

> **Production build & local pilot:** Run `npm run build && npm run pilot` to run the compiled build with the background Horizon reconciliation supervisor.

---

### Step-by-Step Walkthrough (Merchant → Group Leader → Payers)

1. **Merchant creates a link:** Connect Passkey or Varial → enter item name, USDC total, and expiry → copy or share the checkout link.
2. **Group Leader splits the order:** Open the checkout link → pick **Pay in full** or **Split with friends** (2–5 people, equal or custom shares) → select whether you are paying too → send each friend only their private invite link or QR.

   ![Group Leader Split & Private Invitations](docs/screenshots/group-split-invites.png)

3. **Participants join with USDC, XLM, or any held token:** Each friend opens their private link, connects a wallet, selects their payment asset, and clicks **Join checkout** (no funds move yet).

   ![Participant Checkout Paying in XLM](docs/screenshots/participant-checkout-xlm.png)

4. **Atomic signing & settlement:** Once everyone joins, the group leader clicks **Start signing** (available directly on their own payment screen if participating). Every wallet reviews and signs the exact same frozen transaction envelope.

   ![Ready for Signatures — Start Signing](docs/screenshots/group-ready-to-sign.png)

   ![Participant Review & Sign Screen](docs/screenshots/participant-review-sign.png)

5. **Merchant Settlement & Buyer Receipts:** Once all signatures arrive, CrewCheckout submits the transaction to Horizon and confirms settlement. The merchant sees verified USDC settlement before marking the order delivered, and every buyer receives their own verifiable receipt.

   ![Merchant Payment Received & Delivery Control](docs/screenshots/merchant-payment-received.png)

   ![Buyer Payment Confirmed & Receipt](docs/screenshots/buyer-receipt-confirmed.png)

---

## Verified On-Chain Stellar Transactions

CrewCheckout uses classic multi-source Stellar transactions (no Soroban contracts). Judges can independently verify our live Stellar Testnet settlements and atomic failure rollback directly on Stellar Expert or Horizon:

| Proof Case | Stellar Testnet Transaction Hash | Outcome Verified On-Chain |
| --- | --- | --- |
| **2-Wallet Mixed Settlement (USDC + XLM → USDC)** | [`182f8315e4edb3324421146ab8c7b0009da34efbdc8ed6238e52366161ce85d0`](https://stellar.expert/explorer/testnet/tx/182f8315e4edb3324421146ab8c7b0009da34efbdc8ed6238e52366161ce85d0) *(Ledger `6,494,720`)* | Merchant balance `0 → 10 test USDC`. Payer 1 paid `4 USDC`; Payer 2 spent `3.7937724 XLM` (within `4 XLM` limit) for `6 USDC`. Fee: `200 stroops`. |
| **2-Wallet Mixed Settlement (Archived Proof)** | [`c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4`](https://stellar.expert/explorer/testnet/tx/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4) *(Ledger `6,399,099`)* | Merchant balance `0 → 10 test USDC`. Payer 1 paid `4 USDC`; Payer 2 spent `2.8825897 XLM` for `6 USDC`. Verifiable locally via `node scripts/proof.mjs`. |
| **Atomic Rollback Proof (`op_over_sendmax`)** | [`6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0`](https://stellar.expert/explorer/testnet/tx/6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0) | Last conversion exceeded `sendMax` cap → entire transaction rolled back atomically. Merchant stayed at `0`; Payer 1 kept all funds. |

---

## Current Status & Honest Disclosures

- **Practice Demo (`/#demo/2`):** Fully simulated in the browser on one device so anyone can walk through all four stages without a wallet or funds. No transaction is submitted to Stellar in practice mode.
- **Stellar Testnet Sandbox (`/sandbox`):** Live on Stellar Testnet with real multi-wallet atomic transactions, Passkey & Varial signing, and Horizon reconciliation (77 automated unit/integration tests passing).
- **Stellar Mainnet (`/mainnet`):** Implemented with official Circle USDC (`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`), dynamic `/fee_stats`, per-network database isolation, and an explicit `CREW_MAINNET_LIVE=1` guard. Full multi-device physical hardware testing and sponsored reserves for 0-XLM Passkey onboarding are still in progress before open commercial launch.
- **Passkey Browser Support:** Passkey embedded wallets rely on WebAuthn PRF (supported on modern Chrome, Edge, and Safari; browsers without PRF can connect via the Varial desktop extension).

---

## Verification & Automated Tests

CrewCheckout includes 77 automated tests covering multi-wallet atomic signatures, `pathPaymentStrictReceive` caps, tampered-term rejection, Passkey HKDF derivation, dual-network isolation, role privacy, durable submission claims, and Horizon reconciliation.

```bash
# TypeScript check
npx tsc --noEmit

# Full unit & integration test suite (macOS / Linux)
node --test tests/*.test.mjs wallet/*.test.mjs

# Full unit & integration test suite (Windows PowerShell)
node --test (Get-ChildItem tests\*.test.mjs, wallet\*.test.mjs | ForEach-Object { $_.FullName })

# Verify archived Stellar Testnet settlement proofs against Horizon
node scripts/proof.mjs --live
```

---

## Configuration & Deployment

For hosted deployments (Vercel + Neon PostgreSQL or Cloudflare Worker fallback), copy [`.env.example`](.env.example) and configure isolated secrets per environment:

| Variable | Purpose |
| --- | --- |
| `CREW_ENVIRONMENT` | `sandbox` or `mainnet` (required on Vercel/PostgreSQL) |
| `CREW_MAINNET_LIVE` | Set to `1` only when enabling live Mainnet routes |
| `DATABASE_URL` | PostgreSQL connection string (defaults to local SQLite if omitted) |
| `CREW_ORDER_KEY` | Secret key for order tokens and private sessions |
| `CRON_SECRET` | Bearer secret for scheduled Horizon reconciliation & cleanup |
| `STELLAR_HORIZON_URL` | Optional dedicated Horizon endpoint for production reliability |

### Deep-Dive Documentation

- [Architecture & Trust Boundaries](docs/ARCHITECTURE.md)
- [Security Controls](docs/SECURITY.md)
- [Vercel + Neon Deployment Guide](docs/VERCEL.md)
