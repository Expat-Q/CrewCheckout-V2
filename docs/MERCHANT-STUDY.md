# Merchant comparison · X07

The pilot needs evidence that a seller would choose group checkout over their current method. A successful transaction answers a different question. No merchant adoption or savings are claimed in this release.

## Run a matched comparison

1. Recruit sellers who actually sell a single booking for a group. Obtain permission to record timings and outcomes. Use fictional orders with no real money or real tickets. Keep the same seller, group size, amount, devices, deadline and delivery task for each pair. Alternate which method goes first. Separate first-time and repeat users into different files.
2. Observe the existing approach, such as one payer collecting reimbursements or multiple payment links, and CrewCheckout. Start the timer when the merchant begins setup. Stop confirmation time only when the whole booking is confirmed. Give both methods the same cutoff. If funds remain uncertain, mark pending and follow up separately.
3. Record setup, support, reconciliation and delivery as distinct periods of active merchant work. Include wallet and invitation assistance. Count manually sent reminders. Count people who abandon during setup. Include failed and incomplete attempts. Record a primary cause without any personal information, links, order IDs or wallet addresses.
4. Ask who would initiate the checkout, who would handle a missing signer, which step would make the seller abandon it, and who would pay a fee. Ask for an example of an existing booking this would improve. Keep notes separate from numerical results.
5. Compare matched completion times alongside overall completions, abandonment and work per attempted sale. A faster median among the successful pairs can hide lost sales. If wallet onboarding drives failures, retest with wallet-ready groups before broadening the audience.

## Analyse observations locally

Create a JSON array outside the project, one object per pair. Each object contains current and crew records with the fields below. Use whole nonnegative seconds and counts. Keep different baseline methods in separate files.

| Field | Value |
| --- | --- |
| outcome | confirmed, abandoned, failed or pending |
| setupSeconds | Merchant setup time |
| confirmSeconds | Elapsed time through final confirmation, or null unless confirmed |
| followUps | Number of manual reminders |
| supportSeconds | Assistance during the sale |
| reconciliationSeconds | Time checking which contributions actually cleared |
| deliverySeconds | Time issuing tickets and recording delivery |
| cause | Required for an unconfirmed attempt. Choose wallet, coordination, liquidity, deadline, support, network or other. |

Run `node scripts/study.mjs /path/to/observations.json`. The local report lists the denominator, counts, median confirmation time, mean workload by category and causes of nonconfirmation. The paired median compares only tasks confirmed by both methods. Positive seconds saved favor CrewCheckout. The test suite uses synthetic inputs only.
