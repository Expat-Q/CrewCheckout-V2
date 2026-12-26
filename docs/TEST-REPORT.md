# Historical validation · 21 December 2026

[Latest Worker and wallet review](WORKER-REVIEW.md) · [First-visit exercise](../judge/First-Visit.html)

[Current release review and verification steps](RELEASE-REVIEW.md)

| Test | Result | Evidence and boundary |
|---|---|---|
| A · independent extensions | Open | Tested separate SDK signatures, including B signing first locally. Clean Chromium contexts did not expose a wallet. The official Varial 5.54.0 release archive matched its published SHA-256. Full Chromium could not start a profile because the environment denied its socket. Headless shell loaded no extension worker. No real extension approval claimed. |
| B · failure at cap | Passed with three signers | Confirmed over_sendmax after a direct credit and a tentative conversion. All payment effects rolled back. Two-operation variant inconclusive. |
| C · exact output | Passed | Direct plus XLM conversion for public test USDC and separately seeded CREWUSD. |
| D · immutability | Passed offline | 17 tests including 12 body mutations. Previously issued signatures failed on all changed bodies. |
| E · recovery | Passed within prototype | Five coordinator tests and a lost-response exercise on a live USDC transaction. Recovered one fulfillment intent. |
| F · overlapping depth | Passed | Confirmed too_few_offers. No partial settlement. |

[Ledger links and balance changes](TECHNICAL-VALIDATION.md) • [Two-profile extension procedure](WALLET.md)

22 root tests and one wallet integration test passed. The separate missing-B signature probe returned op_bad_auth from RPC before confirmation. That response is not a failed ledger receipt. An initial extra setup signature was also rejected, then removed. No fee is inferred from pre-inclusion errors.

## Release gates

Validate two real extension profiles, including a funded mixed-asset checkout where the second signer is only an operation source. Log public addresses, browser and extension versions, hash and ledger, never seeds or signed copies. Exercise rejection, account switch and expiry. Recheck wallet simulation and sign-only behavior. No major UI work before this gate.

Next verify merchant authentication, invitation ownership, account reserves, liabilities, revoked trustlines, balance and sequence conflicts, expiry scans, precise attribution of external fee bumps and five-person concurrency in the integrated app. The clean-browser sizing check applies only to the probe. No completed merchant or participant product, human study, deployment, submission, real user funds or recorded demo.
