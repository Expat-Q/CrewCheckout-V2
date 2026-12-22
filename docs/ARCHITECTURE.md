# Proposed testnet architecture

One Next.js App Router project with TypeScript, Tailwind and server-only PostgreSQL access. A durable reconciliation job can run on a schedule. SQLite here exercises the locking and recovery model locally. No database service or deployment has been provisioned.

~~~mermaid
flowchart TD
  M[Merchant] -->|Order and shares| C[Checkout API]
  P[Buyer wallets] -->|Commitments| C
  C -->|Same unsigned XDR| P
  P -->|One signature each| V[Verifier]
  C --> D[(PostgreSQL)]
  V --> D
  D --> W[Submission worker]
  W --> H[Stellar testnet]
  H --> R[Receipt reconciler]
  R --> D
  D --> F[Booking outbox]
  F --> M
~~~

## Fee and sequence decision

Recommend A for the pilot. The first consenting buyer supplies sequence and pays fees, with spending and possible network fee displayed separately. Recheck sequence immediately before distribution and submission. Reserve that source across active invoices. Outside transactions can still consume its sequence. Never switch the source after freeze. B would add a coordinator signature, online signing key, fee budget and serialization bottleneck. Reconsider it if observed source conflicts warrant operating that key. C wraps the signed body and shifts fees only. It does not create trustlines, pay reserves or isolate sequence conflicts. Track both hashes for external wrappers. No sponsor or contract required for core settlement.

## Domain and boundaries

| Persisted record | Required properties |
|---|---|
| Merchant and invoice | Verified owner, destination, display name, reference unique per merchant, description, testnet asset, positive int64 total, seat hold, expiry, state, revision |
| Slot and quote | Invoice, slot, hashed one-time invite, unique wallet per invoice, accepted units, send asset, estimated input, cap, path, observed ledger, quote times |
| Attempt | Invoice and version unique, frozen unsigned XDR, network and unique hash, source, sequence, fee bid, bounds, first ledger, expected signers, ordered operations, status |
| Authorization | Attempt and signer unique, encrypted verified signature and verification time |
| Settlement and audit | One receipt per invoice, inner and possible outer hashes, ledger, operation credits, actual inputs and fee, reconciliation result, append-only actor events, one fulfillment key |

Proposed authenticated routes use decimal strings and opaque IDs. POST /checkouts with idempotency key creates an invoice and scoped invites. POST /slots/claim binds one wallet using a fresh signed challenge. PUT /slots/terms requires current revision. POST /freeze is a coordinator action. GET /attempt returns the authorized review and unsigned body. POST /signatures accepts one signed copy for the current hash. GET /status exposes progress only. POST /cancel requests a stop. GET /receipt serves verified public payment facts. Clients cannot submit status, edit the frozen body or trigger fulfillment. Use role checks, no public database writes, private worker credentials and redacted logging.

## Preflight

1. Check 2–5 distinct plain accounts, no participant or merchant as issuer, no memo-required accounts. Verify master-only threshold policy. Sum positive shares exactly in 10⁻⁷ units. Require a clean merchant account and no overlapping maker offers by participants.
2. Read reserve per ledger. Native spendable equals balance less selling liabilities, fee budget and (2 + subentries + sponsoring − sponsored) times base reserve. For credits check authorized trustline and balance less selling liabilities. Merchant headroom equals limit less balance and buying liabilities. Check against the whole order.
3. Allow only XLM and the selected issued test asset. Pin testnet, code and issuer. Prefer test USDC when a fresh route exists. Use CREWUSD for controlled seeded demonstrations in a separate session. No automatic fallback. Limit to empty intermediate paths. Fetch a strict-receive estimate, show input and ceiling, then collect explicit approval. Aggregate order-book depth in operation order. Limit the first public pilot to one routed share if joint quoting is incomplete.
4. Freeze once with expiry at the earliest of invoice, quote and five-minute limits. Show full terms and identity independently of returned XDR. Bind the hash uniquely to the booking, no memo in this version. Revalidate every signature, account and price. A stale or ambiguous attempt enters reconciliation. See [state transitions](TRANSACTION-LIFECYCLE.md).
5. Verify ledger inclusion, network, inner hash, sequence, operation count, sources, destinations, issuer, actual inputs and exact outputs. Record gross credits and check effects. Never use a wallet callback or balance delta alone. Publish fulfillment once after verified success. Recheck inventory separately.

## References

[Operations and transactions](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) · [signatures](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig) · [payment operations](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations) · [paths](https://developers.stellar.org/docs/data/apis/horizon/api-reference/list-strict-receive-payment-paths) · [fees](https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering) · [fee bumps](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions) · [error handling](https://developers.stellar.org/docs/data/apis/horizon/api-reference/errors/error-handling).
