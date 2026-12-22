# What the ledger proved

All links below are Stellar testnet. Balances are isolated account observations. The scripts also check result XDR or operation records. Testnet state is temporary. The evidence directory retains the public measurements, without private keys or executable signed envelopes.

| Case | Ledger and record | Observed result |
|---|---|---|
| Historical CREWUSD | [6369627](https://horizon-testnet.stellar.org/transactions/2893d67092c98568c002eda9eb667f91dd6603678fd69736d716effb525a9e10) | Rechecked successful two-operation record and 200 stroop fee. Original experiment came from the brief. |
| Public test USDC | [6370077](https://horizon-testnet.stellar.org/transactions/28f6766a62937921ca7a3945c6994d91789b35796ade6ba5bde6ca25c0223e6a) | Direct 4 plus 6 via 2.7609051 XLM under 2.8989504 cap. Merchant 0 → 10. Fee 200 stroops. |
| Fresh CREWUSD | [6370086](https://horizon-testnet.stellar.org/transactions/81d157ae138a23115aa137a6bed6864c9b7d250c941fe40c9311505a81e1f5c5) | Direct 4 plus 6 via 12 XLM under 15 cap. Merchant 0 → 10. Fee 200 stroops. |
| Competing routes | [6370088](https://horizon-testnet.stellar.org/transactions/f92bd3f06871d7d38b84da4c7ac70fb35c8a7c00329bc7d856f922dcbfd2486f) | Two separately quoted 3-unit routes competed for 4 available. Second returned too_few_offers. Merchant 10 → 10. Fee 200 stroops. |
| Spending ceiling | [6373011](https://horizon-testnet.stellar.org/transactions/6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0) | Third operation returned over_sendmax. Both earlier successful operation results rolled back. Merchant 0 → 0. Fee 300 stroops. |

The [repeat at ledger 6373023](https://horizon-testnet.stellar.org/transactions/b9a58fd6d2b9c656483286579f208978442c0e0ba00deaf8fab0946b12a7141c) independently reproduced the same three-operation failure with new accounts. The subsequent missing-signature probe returned op_bad_auth with unchanged balances.

## Why the cap test matters

Several direct plus already-underpriced two-operation attempts returned pending or timed out without retrievable inclusion. A separate fee-bump attempt was also inconclusive. Neither silence nor an unchanged balance establishes rollback. The successful negative experiment instead made the price move within the transaction.

The seed transaction offered 10 CREWUSD at 2 XLM each and another 10 at 4. Alice sent 4 CREWUSD, then Charlie requested 6 for up to 15 XLM, consuming 6 of the cheap units in the tentative operation results. Bob requested another 6 for up to 13. The remaining 4 cheap units plus 2 expensive units would cost 16 XLM. The entire transaction failed. Alice retained all 20 CREWUSD, both routed payers kept 100 XLM each, the maker retained its inventory and liabilities, and the merchant received zero. Alice's XLM changed from 100 to 99.9999700 and sequence advanced by one. This proves rollback with sufficient total market depth. It uses three operations and three keys. The original two-operation low-cap experiment remains unconfirmed.

## Assets and integration

The [Stellar testnet USDC issuer](https://developers.stellar.org/docs/build/agentic-payments/x402/quickstart-guide) used was GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5. We acquired four units by testnet path payment before checkout. No Circle account or private liquidity was required. The rate is a test observation with no fiat or production-price meaning. Use USDC for a live run when available and CREWUSD for repeatable price tests. The latter uses a new issuer per run. Another routed token remains outside the proposed two-input allowlist.

Use Node 24 with [Stellar SDK](https://stellar.github.io/js-stellar-sdk/reference/core-transactions/) 17.5.0. In this version encode hash bytes via Buffer for hex, read Horizon SDK ledger_attr rather than its ledger link method, and access the signature value bytes. An early setup lookup misformatted the digest. An [earlier successful send](https://horizon-testnet.stellar.org/transactions/df89570e1b71f848ba94ab9174e84afe185850f4aa823cda806d8267c17b8c9e) stayed pending locally due to the ledger field mismatch. The corrected run used a new disposable group and verified recovery. All earlier incomplete experiments are excluded from the passing count.

## Recovery boundary

The USDC run saved its hash and submission claim, deliberately discarded the network response, reopened SQLite, verified the actual transaction, both operation records, issuer, cap and account changes, and inserted exactly one fulfillment intent. This is a controlled lost response with live settlement. The 504 and competing-worker tests are offline. A full worker must still rescan unresolved attempts after crashes, verify wrapper hashes and handle incomplete history. See [lifecycle](TRANSACTION-LIFECYCLE.md).
