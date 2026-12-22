# Test A · two independent browser profiles

**Open acceptance gate, 21 December 2026.** No configured wallet profiles were available. The local Node verifier passed with two ephemeral SDK keys signing separate copies of the same body. A third key and a replay were rejected. In two clean headless Chromium contexts at 390 and 1280 CSS pixels, the browser independently rebuilt the exact fixture, rendered without horizontal overflow and reported the extension unavailable when Connect was clicked. Neither profile signed. These checks establish neither actual extension approval nor support for signing as the second operation source.

## Integration choice

[Stellar renamed Freighter to Varial](https://stellar.org/blog/foundation-news/freighter-is-now-varial). The npm registry flagged the legacy Freighter API 6.0.2 as deprecated. The [official integration instructions](https://github.com/stellar/freighter-developer-docs/blob/main/extension/installation.md) recommend the successor. The isolated harness pins `@stellar/varial-sdk@7.0.0` with the project's `@stellar/stellar-sdk@17.5.0`. Its browser bundle still exposes `window.freighterApi`.

Use the wallet API to check availability, [request access](https://github.com/stellar/freighter-developer-docs/blob/main/extension/connecting.md), get the active address and verify the **exact** testnet passphrase. Inspect the installed package's `src/signTransaction.ts`. This version accepts `networkPassphrase` and `address`, returns `signedTxXdr` and `signerAddress`, and does not expose a submission flag. [SEP-43](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md) describes other optional provider capabilities. Never use sign-and-submit. [Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit) can add providers later. Require the same two-profile acceptance test, exact-network check and independent verification for each provider, including WalletConnect.

## Execute the isolated signature probe

Use Node 24. Each person needs a separate browser profile with a disposable Varial account on Stellar Testnet. Only public G addresses are used. The probe binds to IPv4 loopback and requires both profiles on the same computer. It does not need account funding. It uses sequence 1 and fresh uncreated merchant and issuer addresses to isolate signing from settlement. Wallet simulation may warn or block this fixture. Never override a safety warning. Record that outcome and repeat using the funded coordinator flow when available.

1. From the project root, install the pinned dependencies and run the verifier test.

   ```sh
   npm ci
   cd wallet
   npm ci
   npm test
   ```

2. Replace the two quoted values below with the distinct public addresses. A is the transaction source. B must sign as an operation source only.

   ```sh
   npm start -- "PUBLIC_G_ADDRESS_A" "PUBLIC_G_ADDRESS_B"
   ```

3. Open [the local test](http://127.0.0.1:4727/) in both profiles within five minutes. Verify each hash against the terminal. Compare both full addresses, merchant, issuer, expiry and fee. A sends 4 CREWUSD directly and covers a 200-stroop fee bid. B delivers 6 CREWUSD through a strict-receive payment capped at 15 XLM. There is no intermediate asset. The total is exactly 10 training units.
4. Choose **Connect Varial** and then **Sign test transaction** in profile B first. Read the wallet prompt. If anything differs or the wallet cannot show the intended details, stop. A valid reply must advance the count to one. Repeat in profile A using the same original unsigned transaction. The server checks the hash, expected key, signature and signature count for each reply, then recombines and rechecks both. Both profiles must show two verified signatures. A duplicate must never increment the count. No envelopes are returned from the signature endpoint. Stop the process after the test to discard its memory.
5. Restart with a fresh fixture for rejection, wrong active account, account switch, expiry and reverse order. Record browser and extension versions, UTC time, testnet hash, public signers, count before and after each action, any warning, and whether any transaction was broadcast. Omit signed envelopes, wallet backups and invite credentials from reports.

**Separate live gate.** Even a successful local probe proves only signature interoperability. Repeat using a real frozen testnet invoice with a current source sequence, active funded accounts, correct trustlines, an authorized issuer, a fresh route and approved amounts. Use an authenticated coordinator and independent review of the invoice and wallet prompts. Submit through the coordinator once, reconcile by hash, then verify exact ledger operations before releasing tickets. The local verifier intentionally has no submission route, account preflight, participant login or durable session store. Never expose it as the checkout backend.

## Proposed screens after validation

- **Merchant** — connect, verify account control, name the event, choose the allowlisted asset and issuer, set the amount and shares, then copy the invite. Keep a simple roster with separate joined and signed counts. Release both tickets only once the verified receipt appears.
- **Participant** — show the event, verified merchant address and allocation before connecting. Present the quote, user-approved maximum, exact merchant credit, issuer, fee payer and time remaining together. Expand all other operations for review. Explain that signing reserves no funds and a failed submitted transaction may still incur fees.
- **Receipt** — distinguish waiting for signatures, checking the ledger, expired and confirmed. Show actual debits, total credit, transaction hash and ledger link only after confirmation. Use a single-column layout on small screens, readable addresses, text status announcements and one primary action per step.
