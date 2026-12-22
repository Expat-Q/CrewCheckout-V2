# Phase 2 · Group booking pilot

The intended use is a single booking for wallet-ready friends who can approve together. If each ticket can be sold independently, separate payments avoid waiting for everyone. For one inseparable sale, CrewCheckout avoids asking one person to front the money, at the cost of coordinating the signing window.

## Coverage of the 33 high-priority findings

| Audit IDs | Implementation and remaining checks |
| --- | --- |
| F01, F02, F03 | The landing page shows who sells the pass, how Ada and Tobi cover 10 test USDC, and why joining and signing are separate. |
| F04, F05 | The offline file labels practice actions, provides direct entry as Tobi, and separates historical SDK examples and their asset issuers from current orders. |
| F06, P05 | Wallet assistance checks Varial availability and network. Seller and payer eligibility run before acceptance. The local pilot restricts phone sharing. Native sharing and wallet setup on physical devices still require testing. |
| M02, M03, M04 | Restore compatible custom amounts, undo split edits and focus invalid fields. Optional tab-local drafts last an hour. Re-enter restricted wallets when restoring a split. |
| M07, M12 | The seller fixes the invoice. A separate leader link grants allocation and invitation powers. Protect this bearer link like a password. Seller history and management require wallet verification. |
| M08, X06 | Event date, quantity, support, delivery and cancellation terms accompany the booking. Delivery, inventory holds and refunds are merchant responsibilities. The pilot has no inventory integration or refund ledger. |
| M09, M13 | Copy or share a private reminder, replace one invite or correct the split before signing. A correction resets all invitations and approvals. Copy activity lasts for the current page and does not prove the recipient opened it. |
| M11 | Wallet recovery shows the reference, deadline, payment state and next action. Refresh the history for a new snapshot. |
| P03, P04 | Buyers receive a role-specific header, help and resume instructions. Other amounts and wallet information are reduced outside signing. The fee payer label stays visible. Signers see transaction details and the public ledger reveals payment information. |
| P06, P07 | XLM estimates expire. The buyer sets the cap. The fee is separate and the first wallet must explicitly agree before joining in the full app. The leader can put the intended fee payer first. |
| P08, P09, S04 | Unjoined buyers can flag a change. Joined buyers prove wallet ownership to leave before signing. The leader starts only after everyone joins. Server time limits signatures to five minutes and the order deadline. Starting requires 90 seconds remaining. Reminders are manual. |
| P10, P11 | Signing checks transaction terms and a tab-local digest. A new tab asks for explicit review. Per-buyer receipts include spend, amount delivered, fee where applicable, reference and verification time. |
| S05 | Only confirmed payments can be marked delivered. The seller records a manual handoff once. External delivery failures must be resolved with the merchant without charging again. |
| S06 | Single-process browser and global request limits, restart tests, a background checker and a backup command support a private pilot. Public use still needs operational monitoring, data retention and deletion rules, managed backups and shared coordination across instances. |
| X01, X03 | Compact summaries and a sticky payment action on phones, keyboard navigation and announced status changes. Physical devices and assistive technology still need validation. |
| X04 | Practice a price above the limit, a decline, expiry, outstanding signatures and pending confirmation. Quotes and receipts in practice are fictional. |
| X05, X08 | The demo uses test USDC with an XLM conversion. Historical CREWUSD examples illustrate rollback only. Independent real-wallet settlement and user interviews remain open. |

## Reproduce the checks

Use the Node version in the README. Run these commands in the project directory on a machine with Chromium and Bash. Use the local executable path for CHROME_PATH.

```sh
npm ci
node --test tests/*.test.mjs wallet/*.test.mjs
npm run build
CHROME_PATH=/path/to/chromium bash scripts/offline/run.sh
```

The browser test creates a temporary working directory and separate browser profiles. In-process test keys and simulated Horizon responses cover seller unlock, two wallets, verified withdrawal and rejoining, matching transaction and deadline, and a timeout that blocks delivery. This test never sends funds. The HTML walkthrough separately simulates successful delivery.

## Protect and recover the pilot

Run `node scripts/snapshot.mjs ../crew-backup-001` from the project folder. Choose a new private path outside the project for each snapshot. The tool copies SQLite state with an integrity check and includes the secret order key. Use encrypted storage and limit access to both files. Never share this directory or include it in a code archive.

For recovery, stop the worker and server. Preserve the existing data separately. Restore both files from one snapshot into a clean local/ directory without older WAL files. Verify access using the original merchant wallet. Reconcile outstanding payments and check for bookings created since the snapshot before allowing collection again. A stale snapshot alone cannot prove an order unpaid.

## Before expanding beyond the private test

1. Observe a merchant, leader and two buyers completing a booking using separate real Varial testnet wallets. Verify each prompt, signing deadline, receipt and merchant delivery on the same order.
2. Try a forwarded invite, a disconnected phone, an expired quote and a buyer who needs a different wallet. Test QR and native share on a trusted reachable HTTPS origin.
3. Ask merchants which costs more, an unpaid held seat or losing a whole group booking. Compare completion time and dropouts against one payer collecting reimbursements and individual payment links. Document findings before expanding the event use case.
