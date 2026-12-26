# CrewCheckout private Testnet pilot

[Open private staging](https://crewcheckout-stellar.cloudflare-d-8369.chatgpt.site) · 26 December 2026 · build `18499ce352b1818a`. The owner can sign in on multiple trusted devices with separate Testnet wallet accounts. Other people need individual site access. Never share login credentials. Sign in before opening private checkout links, then reopen the complete link including the fragment if necessary.

The private deployment uses D1 and an encrypted CREW_ORDER_KEY binding. The original pilot initialized a blank legacy record, verified empty before deployment. It remains untouched. The Worker refuses to use a nonempty legacy store. Both schema migrations are applied. Rebuild with npm run edge and package dist/worker/index.js as the Worker entry. Keep the existing hosting project and migrations.

This host has no native minute cron configuration in its deployment interface. CREW_VISIT_SWEEP=1 runs overdue checks on private page visits and authenticated health checks when the previous sweep is at least 60 seconds old. Open order views also reconcile. Keep a seller page open during tests. If everyone closes the app, reopen the order to resume. Health reports the last actual sweep, not an independent scheduler heartbeat. For unattended settlement use the scheduled handler on a cron-capable host. Do not run a second writer on a copy of this database.

## Checklist for independent testers and unattended hosting

1. Run `npm ci` and `npm run test:edge` with Node 24.24. Record the printed build identifier for `dist/worker/index.js`. This includes the React interface and the readiness, quote, health and checkout routes.
2. In a private environment bind a fresh D1 database as `DB`. Apply `edge/drizzle/0000_checkout.sql` and then `edge/drizzle/0001_orders.sql`. Preserve both migrations. Use a separate database for the supervised Node application.
3. Set `CREW_ORDER_KEY` in the private secret store to a cryptographically random 32-byte value encoded as 64 lowercase hexadecimal characters. Back it up separately. Existing orders always require the original key. D1 stores a fingerprint. A missing or incorrect key, or an unmigrated snapshot, blocks shared checkout.
4. Configure a minute cron trigger (`* * * * *`) invoking the worker's scheduled handler. Protect the entire origin, including APIs and alternate routes, with an upstream individual allowlist. Disable direct anonymous worker access. If the host supports only owner access, use an approved staging environment with individual accounts before testing externally.
5. Require HTTP 200 on `/api/health` after a scheduled run, with the expected build ID. Check denial in a clean unauthenticated profile. Use different approved identities for seller, organizer and invited friends. After sign-in reopen the full original link including its fragment. Run a fresh Testnet checkout through wallet approvals, receipts, reload and delivery. Compare the transaction hash and seller balance independently.

## Order persistence and monitoring

Each order has its own compare-and-swap version, journal and delivery outbox. Unique indexes and triggers protect references, request identifiers, transaction hashes and active sources across orders. Challenges and sessions have independent rows with hashed lookup keys. Consuming a challenge removes it atomically. Shared minute limits complement browser budgets.

After a conflict, eligible pre-submission operations can re-read current state twice. A durable pending claim must precede submission. Recovery polls by hash and never resends a transaction. Each scheduled pass handles up to 12 due orders. Watch this limit in a small pilot. Poll leases prevent parallel recovery from double-counting settlement.

Alert an operator on HTTP 503, missing cron heartbeat for three minutes, sweep errors or submissions unresolved for ten minutes. Health reports local readiness and stale counts. Check live connectivity independently through the receiving wallet check. Monitor backlog privately with `SELECT count(*) FROM crew_order WHERE due<=unixepoch()`. Review overdue cases through the authenticated seller view and ledger. Keep fulfillment blocked while uncertain. Never log invitation URLs, proof messages, wallet addresses, signatures, order payloads or secrets.

## Backup, migration and retention

Freeze writes before cutover. Keep an encrypted consistent backup and the matching key in separate access-controlled storage. Never run two writers on different copies. Use a fresh destination. For an old snapshot, restore the legacy export to an offline SQLite file. Obtain the original key through a trusted secret-management channel, then with the secret bound to the environment run:

```sh
node edge/migrate.mjs private/legacy.sqlite private/new.sqlite
```

This validates owner credentials, separates each order and drops transient sessions and challenges. The source is untouched. For D1, apply both migrations to an empty target, then transfer only the new metadata and order rows through an approved private import. Insert orders so the triggers regenerate claims. Do not import duplicate claims. Compare counts and unresolved hashes privately before cutover. Keep access closed until integrity, key matching, seller reauthentication, history, receipts, pending recovery and a second scheduled run pass. Never restore an older snapshot over a store that accepted newer payments without reconciling all newer activity first.

The scheduled task removes expired two-minute challenges, 30-minute sessions and prior minute counters. Expired invites cannot accept new payments. Keep pending, disputed and undelivered paid orders until resolved. Review closed orders after 30 days, archive privately where required and retire isolated pilot databases only after reconciliation and approval. Preserve replay protections for every active installation. No automatic removal of financial history is enabled.

## Private staging verification

From an approved desktop with CHROME_PATH set, run `node scripts/staging-check.mjs https://your-private-origin BUILD_ID` separately for each tester. Supply the exact origin and 16-character release ID printed by the worker build. The check expects an anonymous denial or login redirect for the health API, opens a fresh browser for individual sign-in and verifies the signed-in release and scheduler status. Check anonymous denial on the page and all alternate domains independently. Never paste session cookies into a script.

An optional Analytics Engine binding named CREW_COUNTS records accepted action counts and wallet readiness outcomes. The second numeric field on sign events gives the remaining window in seconds when available. Events carry no order, invitation, address or identity. They measure aggregate traffic. A difference between starts and approvals cannot identify an individual who abandoned a checkout. Use voluntary observation for that question. Leave the binding disconnected until data collection is approved.
