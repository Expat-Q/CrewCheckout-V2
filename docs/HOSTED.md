# Private hosted pilot

Open [CrewCheckout](https://crewcheckout-stellar.cloudflare-d-8369.chatgpt.site) using the owning ChatGPT account on each trusted device. Complete sign-in first, then reopen the entire invitation including the fragment. Use different testnet wallets. Keep the seller profile separate. Do not share your account credentials with testers. Separate people need their own site access before a broader test.

The Cloudflare deployment uses the React app, testnet provider, wallet proofs, transaction checks and checkout logic from this repository. It has an independent D1 database. Node's local orders are separate. The owner-only access gate is part of the security boundary.

## Worker build

Run npm ci and npm run test:edge using Node 24.24. The worker entry point is dist/worker/index.js. Bind a D1 database as DB and apply edge/drizzle/0000_checkout.sql before use. Do not deploy anonymously. The worker build adapts the Node imports, request-local sessions and storage in edge/build.mjs. Re-run the worker integration check after changes to those source modules. Never fall back to browser-only persistence for shared orders.

The small pilot stores a single versioned snapshot, including short-lived challenges, session records, order credentials and transaction state. The worker compares revisions before a write. Only a successful durable pending claim permits submission. Competing requests can see a conflict. Refresh the order to review its current state. Do not pay again while it is pending. This snapshot has a 1.75 MB guard and is for a small private test only. Monitor size, control retention, plan backups and split the storage model before wider use. The rate limits on the Worker are isolate-local.

The hosted worker reconciles on submission and during order reads. Unlike the supervised Node deployment it does not run a permanent background process. Keep a dashboard open or revisit the original order for pending payments. Use the supervisor in DEPLOYMENT.md when continuous reconciliation is required.

The hosted deployment and database binding were confirmed. The compiled worker passed a two-wallet integration test using an offline provider and a temporary SQL database. Earlier live testnet results in TESTNET.md used the Node application. Real Varial prompts, hosted transactions and device sharing still need verification.
