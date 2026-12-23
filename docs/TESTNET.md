# Testnet verification · 22 December 2026

Both browser runs used the built application, isolated SQLite stores and newly generated Stellar test accounts. The second run used the final build with the deployment supervisor and a passing health check. The two bookings used different merchants, wallets and references.

| Run | Ledger | Direct test USDC | XLM spent for 6 test USDC | XLM cap | Merchant balance | Verified operations |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| Integration build | 6387137 | 4 | 2.8171064 | 4 | 0 → 10 test USDC | [Horizon](https://horizon-testnet.stellar.org/transactions/57a984d4c4ce2e454391753ed6f43fa9978a7aa8e5653e88a3236eedd89f7eb7/operations) |
| Supervised build | 6387157 | 4 | 2.8171089 | 4 | 0 → 10 test USDC | [Horizon](https://horizon-testnet.stellar.org/transactions/2d4296749121915d8e3c990aec0f477130afc554924e76c7ddf2b00e106640fc/operations) |

The first wallet paid the separate 200-stroop network fee, equal to 0.00002 XLM. Each payment used one transaction with two operations and distinct payer accounts. The test checked merchant unlock from another profile, the private leader invitation, buyer wallet proofs, fee consent, capped conversion, explicit signing start, matching transaction hashes, exact balance change, both downloadable receipts and persistence of delivery after reload. The delivery record is a test of the manual confirmation flow. No event tickets were sent.

The ledger checks independently fetched the transaction and both operations from Horizon and compared source accounts, amounts, USDC issuer and merchant destination. [Saved results](testnet-results.json) preserve the relevant fields if the network resets. No wallet secrets or private checkout URLs are included.

The offline suite passed 62 tests. Separate browser tests covered withdrawal and rejoining, timeout with blocked delivery, wallet unlock, invalid and replaced invitations, rate limiting and recovery from a service failure. The first outage fixture accidentally included a retry delay header and expected an immediate retry. The corrected test exercises a plain 503 separately from a 429 with Retry-After.

The private HTTPS deployment is documented in [Hosted pilot](HOSTED.md). Real Varial prompts, physical phones, native sharing, container execution and a hosted payment remain unverified. These results establish testnet behavior only. See [the deployment checks](DEPLOYMENT.md) and [the merchant study](MERCHANT-STUDY.md).

