# CrewCheckout · Release review

[Latest Worker and wallet review](WORKER-REVIEW.md) · [First-visit exercise](../judge/First-Visit.html)

26 December 2026 · Private candidate · Testnet only

**86/100. Ready for controlled staging verification. Hold external launch.** Six browser orders settled. The previous conflict between unrelated writes and the returning organizer's missing personal payment line have regression coverage. Device access and real extension prompts are still unverified.

### Readiness ranking

Same weights as the previous audit. These are reviewer estimates of product readiness, separate from hackathon scoring. Each point reflects the remaining evidence and risks described below.

| Area | Before | Now | Observations |
|---|---:|---:|---|
| Backend | 17/20 | 19/20 | Verified settlement, scheduled recovery, stale-payment health and controlled rollback. Test deployed scheduler next. |
| Frontend | 12/15 | 14/15 | Receipt recovery, practice reload and form drafts tested. Physical mobile navigation remains open. |
| Visual UI | 8/10 | 9/10 | Cleaner practice header, earlier amount and spending summary. Custom allocation still requires scrolling. |
| Database | 9/15 | 13/15 | Per-order writes, single-winner claims, migration and restore passed on the local adapter. Managed D1 performance remains unknown. |
| User experience | 12/20 | 16/20 | Named shares, one default mixed example and explicit next actions. No timed human study yet. |
| Wallet | 12/20 | 15/20 | Network, rejected access, readiness and recovery checks. One provider and no installed extension trials. |
| **Total** | **70** | **86** | **+16 points** |

### Independent browser sessions on Stellar Testnet

The local production Next.js server used temporary Friendbot-funded accounts with SDK signing in independent Chromium sessions. Each run checked the actual seller balance, all operation sources and outputs, the transaction hash, each receipt download and delivery state after reload. The first wallet paid 4 test USDC. Each additional payer covered 6 test USDC using XLM capped at 4. Fees are separate. The app recorded manual delivery. No ticket fulfillment service was involved.

| Scenario | Seller received in test USDC | Receipts | Fee in stroops | Ledger and operations |
|---|---:|---:|---:|---|
| Solo | 4 | 1 | 100 | [6446033](https://horizon-testnet.stellar.org/transactions/e4d8b6ef37ed0e6dc52a749460fc442827d48251046275862f7b9e45da03e450/operations) |
| 2 payers | 10 | 2 | 200 | [6446034](https://horizon-testnet.stellar.org/transactions/5d7952edcee1459dfd6d50203bb5e7847e7c9ded916ec017268e9dbfb2babcb9/operations) |
| 3 payers | 16 | 3 | 300 | [6446047](https://horizon-testnet.stellar.org/transactions/dcba052d1c1d93d6044bc1dff56f613da4bda34b8294af84a2013037fc4d8645/operations) |
| 4 payers | 22 | 4 | 400 | [6446047](https://horizon-testnet.stellar.org/transactions/d990de34822ac550fe52b207e8d7678ece522d9b48d2f14bfde17ea2d060e997/operations) |
| 5 payers | 28 | 5 | 500 | [6446038](https://horizon-testnet.stellar.org/transactions/b9e06540eb59695fb6c5093c236be2aa96563f53c4dc58821be29d59db1e7fec/operations) |
| Paying organizer | 10 | 2 | 200 | [6446047](https://horizon-testnet.stellar.org/transactions/46004455eb943f837ed13de9101ad330b5145e520c41efbd77e084c523822cb0/operations) |

All 17 receipt downloads passed. Solo and paying organizers also reloaded, verified their paying wallet and downloaded the correct personal receipt again in the original and a new session. A non-paying wallet was denied that attribution. The organizer can already see group settlement details. Verification identifies the matching contribution. An invitation name alone does not authenticate a person.

A [separate low-cap Testnet transaction](https://horizon-testnet.stellar.org/transactions/720c290b4d5abb9212d97fc0aea74bac510bde77635a4a3c38bed9728ed847b3) deliberately capped the second operation at 0.0000001 XLM. The first operation succeeded provisionally, the second exceeded the cap, and both rolled back. The seller received zero test USDC. The merchant sponsored a fee bump of 300 stroops in this isolated SDK test. The user interface ordinarily blocks a known insufficient limit before submission.

The source archive includes public result data in `evidence/release-checkouts.json` and `evidence/release-low-cap.json`. The six network runs used the payment implementation in this candidate. Final practice layout, documentation and optional worker counters were checked separately. No installed wallets or private hosted deployment were used.

### Four workstreams

- **Customer and merchant experience.** A seller sends one checkout link. The customer chooses a name for their own share or coordinates only. Each other person receives a dedicated invitation. Wrong-share guidance, wallet restrictions, correction and replacement are available. Use the public-address restriction when the recipient is known. A forwarded unrestricted invite can still be claimed first by a different wallet.
- **Wallet connection.** The setup guide covers supported browser, network, test funds, trustlines and receiving capacity. The merchant can reuse terms explicitly and recover drafts. Tested with a browser transport stub at 320 px for missing extension, wrong network, rejection, retry, insufficient capacity and wallet changes. Personal receipt recovery deliberately requires fresh proof after a reload.
- **Backend and storage.** The hosted worker stores orders separately. Challenges, sessions and quotas use separate shared records. Tests covered simultaneous challenges and orders, a disputed claim with one winner, simulated submission timeout, migration, backup plus key restore, rejection of a mismatched key, and two competing scheduled workers settling once after restart. The local adapter uses SQLite. Configure the key, migrations, private access and cron before use. The original owner-only installation remains unchanged.
- **Judge and first-time experience.** Choose **Walk through a sale**, then **Next, open as customer** and **Split 4 USDC + 6 USDC**. The two invited buyers review separate wallets. Signing follows joining. The summary shows the amount spent against the limit and the seller's total. The 81-second captioned walkthrough contains practice captures and two archived Testnet results. Its duration measures edited playback.

### Two-minute question

The default mixed example takes 10 button activations from home through the final signature, down from 16 plus a typed cap. On a 390 × 844 viewport, the default split begins at y=616. Custom creation moved from y=1,647 to y=1,166. Deep custom screens remain a usability risk. Practice restores committed transitions within the tab where session storage is available. Restart clears the example.

Chromium checks covered 13 practice states at 320, 390 and 1,366 px with no horizontal overflow. The phone axe scan reported no violations on the 13 states. Keyboard activation, a price above the cap, quote recovery, mid-signature reload, receipt reload, delivery, restart and custom edit passed at all three widths. Programmatic focus and automated checks do not validate tab order, screen reader comprehension or human completion time.

### Release decision and remaining gates

1. **Private staging.** Apply the two migrations, bind a protected order key, configure a minute scheduler and individual upstream access. Verify the expected worker build and reject anonymous access. Test real D1 backup restoration and scheduler execution after browsers close. No production deployment or repository visibility change occurred.
2. **Real devices.** Use distinct approved identities and installed Varial profiles, including an operation-only signer. Test QR handoff, declined wallet prompts, network change, refresh, return and recovery on a second device. A mobile browser without wallet support must offer a clear transfer path. Verify the submitted hash, exact recipient balance and delivery lock through a real interruption.
3. **New users.** Recruit five first-time visitors without coaching. Proposed gate — four finish the mixed practice order in 120 seconds and explain the private links, separate signatures, spending limit and delivery rule. Require zero wrong-share approvals. Separately observe seller setup and live invitations. Check tab order, screen readers, enlarged text and slow connections. Record elapsed times and anonymous failure categories with consent.

### Reproduce from the source archive

Use Node 24.24, npm and CHROME_PATH pointing to Chromium. Start locally with the following checks.

```sh
npm ci
node --test tests/*.test.mjs wallet/*.test.mjs
npm run preview
node scripts/offline/practice.mjs
node scripts/offline/wallet.mjs
npm run test:edge
npm run build
bash scripts/offline/run.sh
```

65 unit and integration tests passed. Offline browser tests also covered expired, invalid, rate-limited and unavailable links, seller unlock, leave and rejoin, and pending fulfillment locks. The worker's negative key test intentionally emits an availability error. See `docs/HOSTED.md` and `docs/DEVICES.md` for the private staging checks.

The following optional commands create disposable Testnet accounts and transactions. They require public Testnet availability and a liquid direct XLM path. No personal recovery words or wallet secrets are needed.

```sh
for n in 1 2 3 4 5; do CREW_PAYERS=$n bash scripts/run-testnet.sh; done
CREW_ORGANIZER=1 bash scripts/run-testnet.sh
node scripts/usdc.mjs --low-cap
```
