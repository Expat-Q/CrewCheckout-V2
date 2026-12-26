# CrewCheckout

**Group ticket sellers can collect one full payment from different wallets, even when one buyer pays in USDC and another pays in XLM.**

Stellar Hacks Full Orbit · Payments · Stellar testnet

## The problem

A venue sells two tickets together. Ada can pay her share in USDC. Tobi holds XLM. If Ada covers the pair, she has to collect from Tobi later. If the venue takes two independent transfers, it can end up with one paid share and no completed booking.

## What we built

The merchant creates a fixed-price order and shares one private link with a group leader. The leader assigns equal or custom shares to two to five buyers and sends a personal link or QR code to each one. Each buyer proves control of a different wallet, checks the recipient and chooses how to pay. The leader starts signing when everyone is ready.

Each wallet signs the same Stellar transaction. A direct USDC payment and a strict-receive path payment can sit side by side. The XLM payer chooses a spending ceiling. Stellar enforces every required signature and applies the transfers together. The service checks settlement before enabling delivery and gives each buyer a personal receipt.

This approach suits a group that can approve together. The seller avoids accepting a partial transfer for an indivisible sale, while buyers retain control until settlement. A fee can still apply to an included failure.

## What worked on Stellar

In the archived Testnet checkout shown at the end of the practice walkthrough, Ada paid 4 test USDC. Tobi spent 2.8825897 test XLM under a 4 XLM cap to deliver 6 test USDC. The merchant balance rose from 0 to 10 test USDC. Both receipt downloads passed verification.

In a separate three-payer experiment with self-issued CREWUSD, a conversion needed 16 XLM against a limit of 13. All three transfers rolled back. The merchant received zero and the fee was 300 stroops.

- [Successful transaction and both operations](https://horizon-testnet.stellar.org/transactions/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4/operations)
- [Failed transaction](https://horizon-testnet.stellar.org/transactions/6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0)
- [Proof manifest and account setup](docs/PROOF.md) · [Technical design](docs/ARCHITECTURE.md)

Six additional browser runs covered one to five payers and the paying organizer. A separate low-cap test verified rollback with test USDC. [Release checks and transaction links](docs/RELEASE-REVIEW.md).

## What is still open

The full checkout ran on the local Node server with temporary SDK signers. Wallet approval on physical devices and settlement on the private hosted pilot still need a trial. Quotes expire and funds are never reserved. Pending payments block delivery until resolved. Ticket handoff and refunds are manual. We have not measured demand or merchant time savings.

## Run the project

[Source repository](https://github.com/Expat-Q/CrewCheckout) · [Captioned demo](judge/CrewCheckout-Demo.mp4) · [Judge guide](JUDGES.md)

From the downloaded source, open `judge/CrewCheckout.html` for the offline simulation. With Node 24.24 and npm 11.21.3, run `npm ci && npm run build && npm run pilot` and open `http://127.0.0.1:3000`. Run `node scripts/proof.mjs --live` to read both testnet results without signing.

## Work history and disclosures

Expat-Q built CrewCheckout with AI assistance for implementation, tests, documentation and demo production. The dated project records cover a 21 December 2026 prototype with a controlled CREWUSD order book, 22 December browser runs with test USDC and a 23 December filmed rerun and verification tools. The controlled experiment and offline simulation are distinct from the filmed testnet checkout. The names, event and booking are fixtures.

The app uses Next.js, React, Stellar SDK, Varial SDK, Horizon and Friendbot. Settlement uses native Stellar operations. No custom smart contract was deployed. Dependencies and versions are in the lockfile.
