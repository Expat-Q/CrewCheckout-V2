# CrewCheckout · Pitch kit

## One line

CrewCheckout lets a seller collect one full booking payment from several wallets, so nobody has to front the money.

## 30 seconds

You’re buying two tickets with a friend. You have USDC. They have XLM. Who pays first? With CrewCheckout, the seller sets one price, the group leader sends each person a private link and each buyer signs for their own share. Stellar settles the transfers together. In our testnet demo, two buyers paid from different wallets and the seller received exactly 10 test USDC in one transaction.

## 60 seconds

A venue sells its last two tickets as a pair. Ada can pay 4 USDC. Tobi can cover the rest in XLM. If Ada pays for both, she has to chase Tobi. If the venue takes their money separately, it might have to refund Ada.

CrewCheckout lets the venue sell the pair together. The leader sends each person a different invitation. Ada approves 4 test USDC and Tobi sets a limit of 4 XLM. Their wallets sign one Stellar transaction.

Here’s the receipt. Tobi spent 2.8825897 XLM to deliver 6 test USDC. The venue received exactly 10. In a separate test with our own asset, a conversion exceeded its cap. Even the first payment rolled back. Only the network fee remained.

We’ve verified this on Stellar testnet with SDK signers. Our next step is testing installed wallets on separate devices and measuring how much work the checkout saves a seller, if any.

## Questions judges may ask

**Why use this instead of individual links?** Individual links are useful when buyers can pay at different times. This product is for a sale the merchant cannot split. Every buyer needs to be available during signing.

**Is this a multisig account?** Each buyer keeps their own account. Each authorizes their operation in the same transaction. There is no shared account.

**Could a buyer lose money on failure?** The payment operations roll back together if the transaction fails. An included failure can charge the fee payer. A timeout needs investigation before anyone tries again.

**Why no Soroban contract?** Operation sources, strict receive and atomic execution already supply the settlement behavior. The coordinator handles order state, permissions and verification.

**What is original here?** OneTab has demonstrated atomic group payment. CrewCheckout focuses on a seller pricing a single booking, a leader assigning unequal shares, and separate wallets using different inputs with a bounded conversion.

## X Basic thread · hold until public access is verified

Attach the captioned MP4 to post 1. Use the thumbnail description below wherever the publishing interface accepts alternative text. Check event tags and organizer requirements at posting time.

1. Two friends want a pair of tickets. One holds USDC, the other XLM. Who fronts the money? I built CrewCheckout so they can pay separately while the seller gets one complete payment. Here’s the Stellar testnet demo.
2. The seller sets one price. The group leader sends a private link to each buyer. Ada pays 4 test USDC. Tobi caps his spend at 4 XLM. He spends 2.8825897 XLM to deliver the other 6 test USDC. The seller gets all 10.
3. Each wallet signs the same Stellar transaction. A strict-receive payment fixes the output and caps the XLM input. See both operations here https://horizon-testnet.stellar.org/transactions/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4/operations
4. I also tested a cap breach with a separate test asset. All three transfers rolled back. The network fee still applied. The ledger tests used SDK signers. Next up is testing installed wallets on separate devices. https://github.com/Expat-Q/CrewCheckout

**Thumbnail description** • CrewCheckout’s landing page shows a purple valley with hot air balloons. The caption asks which friend fronts the money.

**Video description** • A practice checkout follows two buyers from invitation to receipt. Separate archived evidence shows a 10 test USDC settlement. A separate CREWUSD transaction fails and credits zero. The film has open captions and no audio.
