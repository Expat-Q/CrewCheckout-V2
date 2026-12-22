# Phase 3 · Remaining audit items

| Finding | Change and verification |
| --- | --- |
| F07 | Keyboard focus, Escape and Back navigation preserve the visitor's place. Tested with the section links and FAQ in Chromium. |
| F08 | Spending limits and network fees use plain language, with technical details available for inspection. The destination remains visible. |
| M14 | The merchant reviews proceeds, receiver, duration and manual handoff. The group leader reviews the actual split, restrictions and fee payer before generating invitations. |
| P12 | Invalid, replaced, locked, offline, busy and unavailable states provide different recovery instructions. A database trigger keeps only digests of superseded credentials, so a replaced link can be recognized after restart. Older links rotated before this change may still report invalid. |
| P13 | Joining, signing and settlement have separate progress steps. Closed attempts display their outcome without implying that abandoned approvals remain active. |
| S07 | Hidden tabs suspend status polling. Requests back off on errors and respect Retry-After. Permanent failures stop polling. The supervised worker can reconcile without an open page. |
| X02 | Larger touch targets and responsive checks at 320, 390, 768 and 1360 CSS pixels. Physical-device validation remains open. |
| X07 | A matched-task protocol and local analysis utility are included in MERCHANT-STUDY.md. No interviews or baseline measurements were available. |

## Pilot boundaries

Use DEPLOYMENT.md for supervised startup. Each private invitation is sensitive. The leader can correct a split and invalidate all invitations, so send the leader link only to the intended coordinator. Seller names are self-reported. A wallet proves control of a key. External inventory, real ticket delivery and refunds remain the seller's responsibility.

The command below runs the complete testnet checkout after a local build. It creates temporary SDK accounts, requests testnet faucet funds, obtains test USDC, and makes a public Stellar testnet payment. It requires a direct XLM route at the configured maximum, a reachable faucet and a compatible local Chromium executable. A temporary test database and generated wallets are discarded. Public transaction records remain on testnet until a network reset. Use only for testing.

```sh
CHROME_PATH=/path/to/chromium bash scripts/run-testnet.sh
```

The browser signs with ephemeral SDK keypairs through a wallet transport substitute. No extension prompt, physical phone, third-party ticket delivery service or production asset is tested. The merchant delivery flag records a simulated ticket handoff. For a fully offline regression including unavailable links and a submission timeout, use scripts/offline/run.sh instead.
