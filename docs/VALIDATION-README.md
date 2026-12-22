# CrewCheckout

**Pay together, with different assets, in one Stellar transaction.**

Two friends want the last pair of tickets. One has 4 test USDC. The other wants to cover the remaining 6 in XLM without a blank cheque. Both authorize a single transaction. The organizer receives the full 10 or no payment from that transaction. Signing reserves no money. Network fees can still apply on failure.

**Research and testnet prototype · December 21, 2026.** This repository runs isolated experiments and a wallet probe. Customer checkout, a hosted merchant workspace and production fulfillment are still pending. No mainnet or participant secrets.

## How to run

Use Node 24.24 and npm 11 from this folder. No environment variables or credentials required.

~~~sh
npm ci
npm ci --prefix wallet
npm test
npm test --prefix wallet
npm run verify
~~~

Verification is read-only and needs live Horizon access. It checks recorded transactions, signed sources, settlement attributes and results. Historical records can disappear after testnet resets. Public observations are under evidence/.

**One-command live demonstration after installation**

~~~sh
npm run demo
~~~

This uses disposable in-memory keypairs, Friendbot, two new accounts, USDC trustlines and a purchase of 4 test units. It then sends a mixed payment through the public test order book, discards the response, reopens local SQLite, checks the ledger and asserts one fulfillment event. Allow several minutes. Quoted rates can change. A timeout is unresolved. Inspect the saved transaction hash before any further action. Each invocation creates a different isolated experiment.

- Run node scripts/atomic.mjs for self-issued CREWUSD, seeded offers and competing routes. The script stops if the hash cannot be confirmed.
- Run node scripts/depth.mjs for a two-price book, a direct payment and two competing strict-receive payments. This also probes missing authorization. Both scripts use disposable accounts and deliberately generous fee bids for controlled tests. Never transfer these bids to the consumer UI.
- Follow [wallet instructions](docs/WALLET.md) for the separate loopback probe. It never submits. Evidence from SDK signers does not establish extension support.
- Run the scripts from the repository root. Keep local/ private. No seed phrases, production credentials or server signing keys are required.

## Evidence and next build

Read [test results](docs/TEST-REPORT.md), [technical validation](docs/TECHNICAL-VALIDATION.md), [competition and market](docs/RESEARCH.md), [competitors](docs/COMPETITORS.md), [architecture](docs/ARCHITECTURE.md), [state transitions](docs/TRANSACTION-LIFECYCLE.md), [security](docs/SECURITY.md), [delivery plan](docs/IMPLEMENTATION-PLAN.md) and [demo script](docs/DEMO-SCRIPT.md).

## Deployment plan

Keep this validation kit local. For the planned web release, provision a separate testnet Postgres database, apply reviewed migrations and unique indexes, set private database and network settings per .env.example, configure a TLS origin and authenticated reconciliation job, then build the Next.js project and deploy a preview. Test two independent wallet sessions, failure, restart, expiration and one receipt in that preview before promotion. Those migrations, job and web build are future work. Do not deploy the loopback test harness.
