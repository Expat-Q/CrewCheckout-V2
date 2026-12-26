# CrewCheckout · Worker and wallet review

26 December 2026 · Private release candidate · Worker build 3a6b7f79edcb5cfb

**92/100, up from 86. Hold public release.** This score estimates product readiness using the previous audit weights. It is independent of the percentage of passing tests. The target remains 95. Do not count repeated automated runs as new human evidence.

| Area | Prior | Now | Why |
|---|---:|---:|---|
| Backend | 19/20 | 19/20 | One verified Testnet submission through the local Worker. Production network behavior still needs observation. |
| Database | 13/15 | 14/15 | Real Worker runtime with emulated D1 exercised SQL migrations, claims and scheduled checks. Managed D1 recovery and load remain open. |
| Frontend | 14/15 | 15/15 | Fresh production build, browser recovery and full keyboard-only journeys passed across three viewport widths. This score covers the tested Chromium scope. |
| Visual UI | 9/10 | 9/10 | Clearer approval bar and next action. Custom split still requires scrolling. |
| User experience | 16/20 | 18/20 | Stronger invitation handoffs and count of completed approvals. First-visit trial ready. Human results outstanding. |
| Wallet | 15/20 | 17/20 | Better detection of stale connections, bounded wallet prompts, account and signature checks. Installed Varial on different devices remains the largest gap. |
| **Total** | **86** | **92** | **+6** |

## What changed

The earlier SQLite adapter missed two differences in the Worker runtime. A request option prevented outgoing Horizon requests. The service now handles redirects manually and rejects non-success responses. A solo checkout could show a version conflict after a write succeeded. The database now confirms the exact returned order version instead of relying on an affected-row count that can include trigger activity.

The app rechecks the active account when a user returns. An account or network change clears the previous connection and offers reconnection without discarding the form. A pending or failed funds check blocks joining. A timeout never retries a signature automatically. Before sending a signed response, the browser compares it to the reviewed transaction and checks the signature count. The backend verifies the signature.

The seller, organizer and individual payer screens now identify the next person and the number of completed steps. The signing bar shows recipient, asset, share, limit and fee responsibility. The guided split begins at y=582 in a 390 × 844 viewport, with custom creation at y=1,163. The original guided split required scrolling to y=1,647.

## Evidence

[Stellar Testnet ledger 6,449,694](https://horizon-testnet.stellar.org/transactions/9e0b3764468018c8326b8285d02be9425ce7d3481af136081111a9f45f2e3582/operations) recorded the paying organizer and a friend. The organizer paid 4 USDC and the other payer spent 3.5194304 XLM under a 4 XLM cap to deliver 6 USDC. The seller balance rose from 0 to 10 test USDC. Fee 200 stroops. Both receipt downloads, delivery record, fresh-session receipt recovery and non-payer rejection passed. One submission, no pending order after the scheduled check. See evidence/release-worker.json.

The bundled Worker ran in local Miniflare with emulated D1, disposable Friendbot-funded accounts, SDK test signers in Chromium and a Node bridge to public Horizon. No installed wallet prompts, public deployment or real ticket delivery. This is a new two-person run. The earlier one-to-five payer matrix used the Node server. See docs/RELEASE-REVIEW.md for that historical baseline.

- 65 automated tests passed. Production Next.js build passed.
- Solo, coordinating-only and paying-organizer flows passed in both local Node and Worker timeout tests. Delivery stayed blocked and the Worker made three submissions for three orders with no duplicate after scheduling. The test explicitly invokes the scheduler. Hosted cron timing is unverified.
- Missing extension, wrong network, rejected access, reconnect, insufficient capacity, draft restoration and account switching passed using a wallet transport stub. An unsigned response was rejected before posting a signature. Manual retry worked.
- Tab and Enter alone completed the default practice journey at 320, 390 and 1,366 px. Additional tests covered refresh mid-signature, adverse price, reset and completion. 39 practice screen checks and the phone axe scan found no horizontal overflow or reported violations in that sample. Screen-reader and physical-device testing remain open.

## How to earn the remaining points

1. **Real wallet evidence, up to three points.** On individually authorized private staging, use distinct installed Varial wallets. Include a non-source signer, reject and retry, switch network and accounts, transfer a QR link, reload and recover a receipt. Check exact payment and fee against Horizon. A failed or skipped step earns no credit for that behavior.
2. **First-time users, up to two points.** Give five new visitors judge/First-Visit.html individually, with no coaching. It is a self-contained simulation. Ask them to use the sample settings. Timing starts at Begin task and stops when the standard 4/6 mixed example reaches its receipt. A custom order or different assets fall outside this exercise. Refresh restarts the trial. The local quiz checks who invites, joining versus paying, a cap failure and delivery. No responses are transmitted. Record first-attempt seconds, answers, wrong-share events and help needed with consent. Require at least four unassisted completions within 120 seconds with all four answers correct, and zero wrong-share approvals. The trial interface was tested with automation only.
3. **Hosting and visual checks, up to three points.** Verify anonymous denial and separate tester access, real D1 backup restoration, overdue-payment alerts and unattended scheduled reconciliation. Check small screens with enlarged text and an actual screen reader. See docs/HOSTED.md and docs/DEVICES.md.

## Reproduction

Use Node 24.24, npm ci, and CHROME_PATH pointing to Chromium. Keep any temporary installation outside production dependencies.

```sh
npm run preview
node scripts/first-visit.mjs
node scripts/offline/keyboard.mjs
node scripts/offline/practice.mjs
node scripts/offline/wallet.mjs
node --test tests/*.test.mjs wallet/*.test.mjs
npm run test:edge
npm run build
bash scripts/offline/run.sh
npm install --no-save --package-lock=false miniflare@4.20260730.0
node edge/runtime.mjs
```

Optional fresh Testnet run using disposable accounts and public network resources.

```sh
CREW_ORGANIZER=1 node edge/runtime.mjs --testnet
```
