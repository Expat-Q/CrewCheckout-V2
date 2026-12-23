# Test evidence and wallet provenance

**Snapshot** • 23 December 2026. The film used a clean local checkout of pilot revision `3205c315a619263e76163f4919706affb87a1ca2`. This identifies the local source before documentation changes. The filmed harness added browser captures and fixed the viewport at 1152 × 650. The scripts use independent browser sessions on one host.

## What happened to the wallets?

No smart contract was deployed. The deployment is a web app with coordination and storage. Stellar's built-in operations settle the order. There is no contract ID, contract deployer or pool wallet.

1. [The browser harness](../scripts/browser-testnet.mjs) creates three temporary Stellar keypairs in memory using `Keypair.random()`. A is Ada, B is Tobi, M is the merchant. The leader can assign shares without a funded account.
2. Friendbot funds A with test XLM. A creates B and M with 90 test XLM each. A and M authorize trustlines to the allowlisted test USDC issuer. A converts test XLM for 4 test USDC. [Inspect the setup transaction](https://horizon-testnet.stellar.org/transactions/8856fe3ebd0f87541d74c38736ca1c7821df2d0b96a6efa7375fd1522b8c1961/operations).
3. The harness supplies the extension message interface in isolated Chromium sessions. It signs account challenges with the relevant SDK key. Only A and B sign the payment. Both transaction copies must hash to the same value. The app receives replies, not secret keys. The test does not read a personal wallet or use real funds.
4. The temporary signer process exits without exporting the seeds. Public account IDs and ledger history may remain on testnet. A rerun generates new accounts. The separate [depth experiment](../scripts/depth.mjs) generated six temporary keys for its issuer, maker, merchant and three payers. Friendbot funded its issuer, which created the other accounts with 100 test XLM each.

## Evidence by claim

| Claim and expected result | Observation and evidence | Scope |
| --- | --- | --- |
| One buyer per slot, even with distinct roles | [Identity tests](../tests/identity.test.mjs), [order tests](../tests/orders.test.mjs), [browser scenario](../scripts/browser-testnet.mjs) and [film](../judge/CrewCheckout-Demo.mp4) at 00:25–00:53 | Test accounts. Open links can be forwarded. |
| Both signatures cover the reviewed payment | Browser harness collected one distinct hash across signing calls. [Consent](../tests/consent.test.mjs) and [signature tests](../tests/signatures.test.mjs) check altered or mismatched replies. | SDK signatures. Installed extension prompts remain untested. |
| A 4 + 6 checkout credits one merchant exactly 10 | [Local observations and Horizon fields](filmed-run.json) at 09:45:53 UTC. Ledger 6,399,099. Two receipts. 200 stroops. [Earlier runs](TESTNET.md) reached the same total. | Observed on testnet. One successful filmed order, two earlier successes. No throughput or success-rate inference. |
| A late cap breach rolls everything back | [Depth fixture](../evidence/depth-G7JHQ7H3L5.json), first test, ledger 6,373,011. First buyer 20 → 20 and seller 0 → 0 CREWUSD. 300 stroops charged. | Observed on testnet with a custom asset. Different transaction and code path from the filmed order. |
| A timeout never unlocks delivery by itself | [Worker integration](../edge/check.mjs), [browser fixtures](../scripts/offline/) and [gateway tests](../tests/gateway.test.mjs). Pending survived a simulated timeout. | Simulated outage. Manual investigation may be necessary. |
| Merchant effort falls compared with existing collections | [Matched comparison protocol](MERCHANT-STUDY.md) records completions, support, reminders and abandonment. | Hypothesis. No interviews, adoption, monetary or time savings claimed. |

### Success · test USDC

[Transaction](https://horizon-testnet.stellar.org/transactions/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4) · [Operations](https://horizon-testnet.stellar.org/transactions/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4/operations) · [Screenshot](../judge/Payment.jpg)

- Hash `c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4`
- Test USDC issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
- Merchant `GCW5P62JLOPJ5J55AUY2MJLB6ZNH3JN56JVC2VOGR6WPTLHIWBLCFSZ7`
- Direct payment of 4 test USDC plus a conversion spending 2.8825897 XLM for 6 test USDC. Cap 4 XLM. Merchant balance 0 → 10 test USDC. The 200-stroop fee was separate.

### Refusal · controlled CREWUSD experiment

[Failed transaction](https://horizon-testnet.stellar.org/transactions/6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0) · [Experiment notes and repeat](TECHNICAL-VALIDATION.md)

- Hash `6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0`
- Ten units cost 2 XLM each, then ten more cost 4 each. After a direct payment, the first conversion tentatively used six cheaper units. The last six would cost 4 × 2 + 2 × 4 = 16 XLM. Its maximum was 13 XLM.
- Operation three returned `over_sendmax`. The transaction failed. Alice’s sequence advanced and she paid the fee. Neither the earlier two-operation timeout nor the simulated price warning in the film establishes ledger failure.

### Recheck

From the root, `node scripts/proof.mjs` checks archived fields for consistency. Adding `--live` fetches both Horizon results and the two successful operations, including the actual XLM input and cap. It compares the failed result XDR byte for byte with the archived record. Both checks passed on 23 December. This read-only check does not reconstruct historical balances or verify UI interactions. Those observations come from the harnesses. A testnet reset may make public evidence unavailable. [Reproduction guide](../JUDGES.md)
