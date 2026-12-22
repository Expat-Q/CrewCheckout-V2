# Three-role checkout and critical audit findings

| Finding | Current behavior | Check before rollout |
| --- | --- | --- |
| M01 · Previous order appears | New testnet orders start blank. The seller can explicitly restore an unsent draft in the same tab. Practice edits preserve entered fields. | Create a second pass and check that no previous terms are prefilled. |
| M05 · Seller authority | A wallet challenge binds the receiving account and invoice. A timed seller session protects order reads. Management requires fresh proof. | A verified account does not establish business identity. Verify the seller name independently. |
| M06 · Late eligibility errors | Check the seller on issue and buyers at join, then recheck before submission. Identify the responsible role and show private repair details. | Balances and available routes can change. |
| M10 · Duplicate retry | A unique seller reference and request ID recover an order. Retry retains invoice terms and rotates access credentials. | Reuse the same reference. Different references represent different bookings. |
| P01 · Forwarded invitations | Each invitation covers one share. A distinct wallet must prove control. The leader can restrict a share to a specific wallet or rotate a link before signing. | An unrestricted link can be claimed by the first eligible holder. A name alone is a label. |
| P02 · Late recipient disclosure | Buyers see the seller, destination, share and fee responsibility before committing. Signing reveals transaction details to all signers. | Compare the destination with a trusted source. |
| S01 · Preflight failure | Retry temporary checks on unchanged terms. For a changed payment, stop collection, resolve the old attempt, then obtain fresh approvals. | Avoid creating another invoice to bypass a lock. |
| S02 · Unknown outcome | The worker checks the original hash, backs off and flags prolonged uncertainty. A missing receipt can resolve as unpaid only after confirmed expiry and proof of unused source sequence from sufficiently current ledger data. | An advanced sequence or unavailable evidence can leave an order locked. Manual investigation may still be needed. |
| S03 · Ambiguous cancellation | The UI distinguishes stopped collection, pending verification, proven nonpayment, settlement and delivery. | Cancellation cannot revoke exported signatures. Deliver only on verified payment. |

## Release checks

The offline suite exercises store concurrency, wallet proofs, API permissions and reconciliation. Simulated browser sessions exercise the handoff and timeout path. Still needed are real Varial prompts, testnet settlement with independent devices, and operational review of storage, access and unresolved cases. The leader link is a bearer credential. Seller labels are self-reported. No automatic ticket issuance is included.

Ledger references include [transaction preconditions](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) and [Horizon consistency](https://developers.stellar.org/docs/data/apis/horizon/api-reference/structure/consistency).
