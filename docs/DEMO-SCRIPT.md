# CrewCheckout · Film transcript

The film uses edited browser captures of a local supervised build on Stellar testnet. Waiting and navigation are condensed. The SDK test harness signs in place of an installed wallet. The price refusal is an offline simulation. Evidence cards use recorded ledger data. Playback is silent with open captions.

[Video](../judge/CrewCheckout-Demo.mp4) · [Captions](../judge/CrewCheckout-Demo.srt) · [Proof](PROOF.md)

| Time | Screen | Caption |
| --- | --- | --- |
| 00:00 | The booking | Two friends want a pair of tickets. Who fronts the money? |
| 00:06 | The booking | Separate transfers can leave the seller with half a sale. |
| 00:11 | Merchant | Courtyard Live sells both tickets together for 10 test USDC. |
| 00:16 | Merchant | The seller checks the terms and proves control of the receiving wallet. |
| 00:21 | Merchant | The seller shares one private setup link with the group leader. |
| 00:25 | Group leader | The leader assigns 4 USDC to Ada and 6 to Tobi. |
| 00:30 | Group leader | Each buyer gets a private link for their own share. |
| 00:35 | Ada  /  Buyer 1 | Ada joins with USDC and accepts the separate network fee. |
| 00:40 | Tobi  /  Buyer 2 | Tobi has XLM. His share still has to deliver 6 USDC. |
| 00:44 | Tobi  /  Buyer 2 | He sets a 4 XLM maximum. Joining moves no money. |
| 00:49 | Group leader | Both wallets have joined. The leader starts signing. |
| 00:53 | Ada  /  Buyer 1 | Ada reviews both shares and signs the transaction. |
| 00:58 | Waiting for Tobi | One signature cannot settle this booking. |
| 01:02 | Tobi  /  Buyer 2 | Tobi signs the same transaction with a different key. |
| 01:07 | Merchant | Stellar confirms the full payment. The seller can now deliver. |
| 01:12 | Personal receipt | Tobi spent 2.8825897 XLM. Each buyer has a separate receipt. |
| 01:17 | Evidence  /  01 | Two operations credited the same seller in one transaction. |
| 01:24 | Practice mode | What if the price rises? This sample quote blocks Tobi from joining. |
| 01:30 | Evidence  /  02 | In a separate CREWUSD test, the last conversion exceeded its cap. |
| 01:37 | Evidence  /  02 | All three transfers rolled back. The network still charged a fee. |
| 01:43 | Transaction review | Stellar lets each operation draw from a different authorized wallet. |
| 01:50 | Transaction review | Strict receive fixes the seller’s amount and caps Tobi’s spend. |
| 01:56 | Merchant | Delivery is a manual record. A timeout would keep delivery blocked. |
| 02:02 | What remains | This run used SDK test keys. Physical wallet prompts still need testing. |
| 02:08 | Try CrewCheckout | Open the practice checkout or verify both results with Horizon. |
