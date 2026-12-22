# Checkout lifecycle

A merchant invoice can have multiple attempts and only one settlement. The invoice identifies a booking. Each attempt has its own immutable testnet transaction. A wallet signature authorizes that exact body and reserves no funds. Cancellation in the app can stop the coordinator from submitting. Anyone who has enough valid signatures could still submit independently.

## State and authority

This is the proposed application protocol. The offline experiment at the end covers the critical subset from freeze to fulfillment intent. Every command checks actor, invoice, expected revision, current state and expiry on the server. Transitions absent from the table are denied. The coordinator records an audit event in each write transaction.

| Current state | Next state | Who can trigger it and when |
|---|---|---|
| DRAFT | OPEN | Authenticated merchant publishes a unique booking reference, destination, asset, positive amount, participant slots and invoice expiry. Lock commercial terms. |
| OPEN | QUOTING | Coordinator checks two to five distinct authorized wallets, accepted shares summing exactly to invoice units and a consenting participant A as transaction source. |
| QUOTING | OPEN | A participant changes a commitment, rejects a cap or cannot get an acceptable route. Increment revision and invalidate prior quotes. |
| QUOTING | READY_TO_SIGN | Coordinator checks accepted quotes, trustlines, balances, fee and sequence. Reserve A, freeze a complete unsigned body, commit its hash and only then distribute. |
| DRAFT, OPEN, QUOTING | CANCELLED or EXPIRED | Merchant cancels or scheduler observes invoice deadline before any live body exists. Close invitations. |
| READY_TO_SIGN | AWAITING_SIGNATURES | First expected wallet returns a verified signature for this version. |
| AWAITING_SIGNATURES | AWAITING_SIGNATURES or READY_TO_SUBMIT | Signature verifier inserts a new expected signer, then counts under lock. Advance only when all required authorizations verify. |
| READY_TO_SUBMIT | SUBMITTING | One worker wins a conditional update after final signature, intent, time, liquidity and account checks. Commit before I/O. |
| READY_TO_SIGN, AWAITING_SIGNATURES, READY_TO_SUBMIT | CONFIRMATION_PENDING | Coordinator stops distribution and new sends on cancellation request, expiry, stale route, changed account state or an external submission signal. Start reconciliation even with incomplete server signatures. |
| SUBMITTING | CONFIRMATION_PENDING | Worker receives a response or times out. A watchdog also polls orphaned claims. No second worker sends. |
| SUBMITTING, CONFIRMATION_PENDING | SETTLED | Reconciler verifies successful inclusion and every expected payment. Commit receipt and fulfillment outbox together. |
| SUBMITTING, CONFIRMATION_PENDING | FAILED | Reconciler proves failed inclusion of the matching transaction and source sequence consumption. Record fee and operation codes. |
| SUBMITTING, CONFIRMATION_PENDING | EXPIRED | Reconciler proves complete absence through a ledger closed strictly after the transaction deadline. |
| FAILED, EXPIRED attempt | OPEN for next attempt | Merchant or authorized group explicitly retries a still-open, unexpired booking after safe release. Retain old attempt, clear commitments and quotes, obtain fresh approvals. A cancellation request closes the unpaid booking instead. |

SETTLED, cancelled bookings and invoices past their own deadline with no outstanding attempt are terminal. Pending confirmation can outlive the booking deadline. A later discovery of successful payment must still be recorded. Hold the booking inventory while payment is uncertain. If fulfillment is impossible, flag manual merchant resolution.

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> OPEN
  OPEN --> QUOTING
  QUOTING --> OPEN : revise
  QUOTING --> READY_TO_SIGN : freeze
  READY_TO_SIGN --> AWAITING_SIGNATURES
  AWAITING_SIGNATURES --> READY_TO_SUBMIT
  READY_TO_SUBMIT --> SUBMITTING : claim
  SUBMITTING --> CONFIRMATION_PENDING
  READY_TO_SIGN --> CONFIRMATION_PENDING : stop
  AWAITING_SIGNATURES --> CONFIRMATION_PENDING : stop
  READY_TO_SUBMIT --> CONFIRMATION_PENDING : stop
  CONFIRMATION_PENDING --> SETTLED : verified success
  CONFIRMATION_PENDING --> FAILED : included failure
  CONFIRMATION_PENDING --> EXPIRED : proved absence
  FAILED --> OPEN : new attempt
  EXPIRED --> OPEN : booking still valid
  SETTLED --> [*]
```

The diagram emphasizes signing and recovery. The table also covers early cancellation and direct reconciliation during an outstanding send.

## Persistence and concurrency

- A merchant-scoped unique booking reference prevents a second checkout for the same order. Reusing an idempotency key with changed terms is a conflict. A coordinator cannot prevent a merchant from inventing a new booking reference for the same real-world purchase.
- Store integer amounts in 10⁻⁷ units and decimal strings at API boundaries. Store source sequence as a lossless integer. Bind the opaque booking reference to the unique transaction hash in storage. This version disallows memos. Enforce unique network and transaction hash across all bookings.
- Lock the invoice row, compare the expected revision, validate the quote snapshot and insert a monotonically increasing version in one database transaction. Add unique indexes for one live version per invoice and one live reservation per network and source. A source reservation only coordinates this service. Other apps can still spend A's balance or sequence.
- Persist the last observed ledger **before** distribution, the immutable unsigned XDR, network, selected routes, source, sequence, fee, signer set and nonzero maxTime no later than quote and invoice deadlines. Never issue a body before commit. Store verified signatures privately with unique version and signer. Keep signed envelopes out of logs, links and public progress responses.
- Lock the current version on both signing and stop commands. If the worker already claimed it, record cancellation intent only. A delayed response cannot downgrade a terminal state. Use a unique invoice key for the receipt and fulfillment outbox. The merchant must deduplicate delivery using the invoice key because a crash after an external side effect can cause redelivery.

## Recovery decision

1. After a crash or ambiguous response, read the stored testnet hash. Poll Horizon by the **inner transaction hash**, including when someone else might have wrapped it in a fee bump. Back off with jitter, respect rate limits and persist the next check time. The prototype chooses a single send. A crash before transmission may therefore consume the entire signing window.
2. Check network, inclusion ledger, canonical body hash, source, sequence and result. Verify the ordered payment list including sources, destination, asset issuers, exact amounts, paths and caps against the frozen intent. Record actual network fee, outer hash when applicable, and any actual send amounts that ledger records substantiate. Never infer settlement from a balance delta alone.
3. A 404, gateway error, local clock expiry, changed source sequence, queue rejection or incomplete history leaves the attempt pending. A sequence change could be the payment itself. A failed inclusion must show that this attempt consumed its sequence. An error returned before inclusion is insufficient.
4. For expiry, obtain contiguous canonical testnet history from the saved observation point through a ledger closed strictly after maxTime. Check every relevant transaction, including inner hashes and unsuccessful transactions. Detect pagination gaps, index lag, resets and retention loss. If the evidence is incomplete, block replacement and escalate for review. Never treat a single unsuccessful hash lookup as proof of absence.
5. On safe release, re-read the network sequence, rebuild a fresh version and collect all signatures again. No automatic increase in spending caps. If any verified payment is found, settle once and permanently block further attempts.

## What was exercised

Run `node --test tests/coordinator.test.mjs` from the project root with Node 24. Five offline tests passed. Two connections use the same temporary SQLite file. Test E deliberately throws a 504 after the second connection observes the committed claim. Both handles close and reopen. A missing lookup after local expiry keeps the version locked. Two concurrent successful lookups then create exactly one fulfillment intent. Other cases cover a stalled sender, expiry evidence gaps, stale version writes, duplicate source claims and receipt mismatches.

The experiment uses a trusted snapshot at freeze and collapses individual signature collection into a private verified-ready call. It injects the send callback and trusted ledger evidence. It does not implement an HTTP service, wallet verification, actual history scanning, a production queue or delivery. Never expose these methods to clients. A deployed coordinator needs durable shared storage, authenticated adapters and an independently tested reconciliation worker. Do not rely on a serverless instance's local disk.

## Protocol references

- [Stellar transaction sources, atomicity and time bounds](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions)
- [Horizon submission, timeout handling and inner-hash polling](https://developers.stellar.org/docs/data/apis/horizon/api-reference/errors/error-handling)
