# CrewCheckout

[Deploy on Vercel with Neon](docs/VERCEL.md)

[Latest Worker and wallet review](docs/WORKER-REVIEW.md) · [First-visit exercise](judge/First-Visit.html)

**Sell a pair of tickets as one booking. Let each buyer pay their own share from a different wallet, without anyone fronting the full price.**

[Watch the 81-second walkthrough](judge/CrewCheckout-Demo.mp4) · [90-second judge guide](JUDGES.md) · [Check both ledger results](docs/PROOF.md) · [Stellar Hacks Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail)

[Open CrewCheckout on Stellar Testnet](https://crew-checkout.vercel.app) and try practice without a wallet or password. Real Testnet orders require wallet verification.

**Offline demo.** Download the source, unzip it and open [judge/CrewCheckout.html](judge/CrewCheckout.html) locally for the simulation. [Hosted testnet pilot](https://crewcheckout-stellar.cloudflare-d-8369.chatgpt.site) requires owner sign-in. The separate ledger evidence comes from SDK test signers.

[![Courtyard Live’s payment screen showing both tickets settled for 10 test USDC](judge/Payment.jpg)](judge/CrewCheckout-Demo.mp4)

*The actual seller screen from [Stellar testnet ledger 6,399,099](https://horizon-testnet.stellar.org/transactions/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4/operations). Ada paid 4 test USDC. Tobi spent 2.8825897 test XLM to deliver the other 6 test USDC.*

## Create and manage payment links

Enter the seller name, item and total. CrewCheckout generates the reference. Expand optional details to add delivery, contact and refund terms. Unfinished drafts stay in the current tab for up to an hour after the last edit.

On Stellar Testnet, activate a new account with free test XLM if needed. Approve **Enable test USDC** in your wallet to allow incoming USDC from the configured test issuer. This does not supply a USDC balance. Buyers can also pay with XLM when a route is available.

Open **My orders** with the same seller wallet to search loaded orders, share the leader link, duplicate an order or review a closed checkout. Renewing invalidates prior invites and requires fresh approvals. Duplicating creates a separate reference.

Unused first attempts lose checkout details seven days after expiry. Reference and request identifiers remain reserved. Eligible cancelled or previously used expired orders move to the archive after 30 days and can be restored. Payment evidence and unresolved submissions are retained. Vercel runs cleanup in batches on checkout activity, health checks and a daily schedule, so these are eligibility times. See [hosting notes](docs/HOSTED.md).

## Who takes the risk on half a booking?

Imagine Courtyard Live sells two tickets together for 10 USDC. Ada can pay 4. Tobi has XLM. Ada could cover both tickets and chase Tobi later. If the seller accepts separate transfers and only Ada pays, the seller has to decide whether to hold the pair or return her money.

CrewCheckout gives a seller **one settlement decision**. Each buyer approves a specific contribution. The transfers settle together or none of them settle. The network can still charge a fee. This suits wallet-ready groups who can sign together. Independent links make more sense when seats can be sold individually or friends need days to pay.

## One order, three roles

1. **Seller** creates an order and sends one customer a private checkout link. Keep the seller page for tracking. The order reference follows everyone.
2. **Customer** chooses **Pay in full** or **Split with friends**. For a split, enter two to five people including yourself if paying. Select your own name under **Are you paying too?** or leave **Only organizing** selected. Create invitations and send each friend only their private link or QR. Then choose **Pay my share** beside your name. Never forward the organizer URL.
3. **Invited friends** land on their amount and prove control of a wallet. A name is a label. Restrict a share to a known public address to prevent a forwarded invitation being claimed by someone else.
4. **Approve payment.** Once everyone joins, a paying organizer can choose **Start signing** on their own payment screen and then **Sign with Varial**. A non-paying organizer starts signing on the group page. Each friend signs on their original invitation. A solo payer continues to review their single payment. Joining reserves no funds.
5. **Seller** waits for verified settlement, delivers the order and records the handoff. A timeout keeps delivery blocked. Refunds are manual.

**Review build · 26 December 2026.** Open [the practice checkout](judge/CrewCheckout.html) and choose **Walk through a sale**. The demo simulates all actions on one device. The film follows the guided practice flow and ends with separate Testnet records. [Six browser checkouts](docs/RELEASE-REVIEW.md) settled on Stellar Testnet, including one to five payers and an organizer who also paid. They used SDK test signers. Installed wallets and independent devices still require a private trial. The [private pilot](docs/HOSTED.md) serves build `18499ce352b1818a` with D1. Test installed wallets on separate trusted devices.

## Why Stellar matters

| What the group needs | What enforces it |
| --- | --- |
| Each person controls their debit | Different operation sources and [verified signatures on one body](prototype/signatures.mjs) |
| Tobi limits XLM while the seller gets exactly 6 USDC | [Strict-receive path payment](service/stellar.mjs) with a fixed destination amount and a `sendMax` ceiling |
| No half-paid pair | A direct payment and the conversion run inside one atomic Stellar transaction |
| Safe action after a lost response | [Durable submission claim](service/store.mjs) and [Horizon reconciliation](service/stellar.mjs) before release |

Splitting these into independent sends would lose the all-or-nothing guarantee. There is no pooled account or deployed smart contract. The app coordinates signatures and Stellar executes classic operations.

```mermaid
flowchart TD
  M[Merchant] -->|Terms and receiving proof| C[Checkout service]
  L[Group leader] -->|Shares and invitations| C
  B[Buyer wallets] <-->|Review and sign| C
  C <-->|Order and pending claim| D[PostgreSQL, SQLite or D1]
  C -->|One signed transaction| S[Stellar testnet]
  S -->|Horizon receipt and operations| C
  C -->|Verified payment| M
```

[Architecture and trust boundaries](docs/ARCHITECTURE.md) · [Security checks](docs/SECURITY.md) · [Hosted runtime](docs/HOSTED.md)

## Check the outcome

| Filmed or recorded case | Expected | Observed |
| --- | --- | --- |
| [Two buyers, test USDC](docs/filmed-run.json) | One merchant, 4 + 6, at most 4 XLM for the conversion | 0 → 10 test USDC. Two receipts. Fee of 200 stroops. |
| [Separate three-payer test, self-issued CREWUSD](https://horizon-testnet.stellar.org/transactions/6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0) | Last conversion needs 16 XLM against a 13 XLM cap | `over_sendmax`. Merchant stayed at 0. First buyer kept 20 CREWUSD. Fee of 300 stroops. |
| [Simulated provider timeout](edge/check.mjs) | Keep the original attempt locked | Pending state persisted and delivery remained blocked in the browser test. |

The failure used a controlled order book and a different asset. The earlier two-operation low-cap attempt timed out and remains inconclusive. [Verify each claim](docs/PROOF.md) or [read the transcript](docs/DEMO-SCRIPT.md).

## Where this differs

[OneTab](https://devpost.com/software/onetab) demonstrates shared atomic payment with equal test USDC shares. [Plug](https://www.useplug.co/help/payments/split-payment) addresses group tickets with individual payments. [StellarSplit](https://github.com/Stellar-split) supports contributions over time. CrewCheckout combines merchant-defined terms, unequal shares and capped mixed inputs in one settlement. The tradeoff is coordinating everyone before expiry. [Comparison and sources](docs/COMPETITORS.md) · [Merchant study plan](docs/MERCHANT-STUDY.md). Demand and time savings remain unmeasured.

## How to run

Use Node 24.24.0 and npm 11.21.3 from the project root. No secrets or environment variables are required for the default local pilot. Optional settings in [.env.example](.env.example) are `PORT=3000` and `CREW_BIND=127.0.0.1`. The evidence reader needs no wallet.

```sh
node scripts/proof.mjs
node scripts/proof.mjs --live
```

The second command only reads Horizon. If testnet resets, the archived records remain available. For the full local pilot, allow outbound testnet access and persistent writable storage.

```sh
npm ci && npm run build && npm run pilot
```

Open [localhost](http://127.0.0.1:3000) and choose **Try the buyer demo** for practice. A real testnet order needs funded test accounts, the required trustlines and compatible wallet profiles. [Set up the wallets](docs/DEVICES.md). The Node supervisor checks pending payments even after browsers close. Run one process and protect the database and order key together.

```sh
node --test tests/*.test.mjs wallet/*.test.mjs
npm run test:edge
```

[Run the opt-in testnet exercise](JUDGES.md) · [Deployment](docs/DEPLOYMENT.md) · [Submission overview](SUBMISSION.md)

## Limits and credits

**Testnet only.** The browser exercise used SDK keys in isolated sessions. Physical devices, installed Varial approval prompts and hosted settlement remain open checks. Quotes can expire. Invitations are sensitive. An unrestricted invite can be claimed by its first eligible holder. Verify the recipient separately. The pilot provides no inventory lock, automatic ticket issuance or dispute protection.

Built by **Expat-Q** with AI assistance for implementation, testing, documentation and demo production. Uses Stellar SDK, Varial SDK, Horizon, Friendbot, Next.js, React and the [locked dependencies](package-lock.json). See the [third-party notices](THIRD-PARTY-NOTICES.txt) for the offline demo. The test fixtures use fictional names. [Work history and disclosures](SUBMISSION.md) distinguish the pilot from earlier experiments.
