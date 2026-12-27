# Testing one booking across devices

Use the deployed HTTPS app and fresh Stellar testnet accounts. The downloadable HTML demo simulates wallet actions on one device. A localhost link only opens on the computer running the server.

## Prepare the group

- Use one receiving wallet and two different buyer wallets. Choose an ordinary single-signer account for each. Keep recovery words and private keys out of the app, chat and support messages.
- Use a browser where the Varial extension is available. Select Stellar Testnet in the wallet. Open the Wallet panel to check detection and network. A successful connection alone does not test the message signature, transaction signature, balance or trustline.
- Have the seller enable the specific test USDC trustline with capacity for 10 USDC. Ada needs 4 test USDC and enough spendable test XLM for the fee. Tobi needs enough spendable test XLM for the chosen maximum. Leave room for account reserves.
- Confirm the test USDC issuer against the checkout's Stellar testnet details. This build expects `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`.
- The group leader can coordinate from another browser without a wallet. If the leader pays, they must also open their own buyer invitation.

## Confirm the release

Open [the public Testnet site](https://crew-checkout.vercel.app) without a password. Use the [staging procedure](HOSTED.md) only for the private Cloudflare fallback. Use the same order reference on every screen. Test both **Only organizing** and the organizer selecting their own name. Confirm only their selected row offers self-payment. After settlement, reload the organizing link and use **Verify wallet for my receipt** with the paying wallet. Compare the downloaded amount and fee to the ledger. Try a non-paying wallet and verify it cannot claim that personal receipt.

## Walk through the booking

1. **Seller** — Create a new two-ticket order for 10 test USDC. Set a unique reference, test contact, delivery promise and cancellation terms. Review the receiving address and sign the verification message. Choose **Share checkout link** and send it only to Ada. Keep the seller URL private.
2. **Ada as organizer** — Choose **Split with friends** and assign Ada 4 USDC in the first slot and Tobi 6 USDC in the second. Confirm the fee payer. Restrict both invitations to the intended public wallet addresses if known. Create the invitations and send Tobi only his own link. The leader link grants control of the split.
3. **Ada** — Select **Pay my share** beside Ada. Confirm the hostname, seller address, reference and share. Choose USDC, acknowledge the network fee, and sign the ownership message to join.
4. **Tobi** — Open the other invitation on a separate device. Check the same seller and reference. Choose XLM, obtain the current quote and enter a maximum that you accept. If the quote exceeds that maximum, stop or choose USDC. Join with your own wallet.
5. **Ada** — Stay on Ada’s payment page. When both buyers have joined, click **Start signing** above the order details. Confirm Tobi sees a waiting message and cannot start signing. The order must have at least 90 seconds left. Everyone has up to five minutes, limited by the order deadline.
6. **Both buyers** — Ada stays on her payment screen and Tobi uses his original invitation. Both select **Sign with Varial**. If Ada reopens the group dashboard instead, she selects **Sign my share** first. Use the same wallets used to join. Compare the full wallet prompt with the expected Stellar testnet destination, assets, amounts, maximum and fee. Only sign matching terms. One signature alone must leave the order unpaid.
7. **Seller** — Wait for confirmed payment and check the exact 10 test USDC increase. Have each buyer download their receipt and compare the transaction hash. Simulate delivery and record it once. Refresh the page and verify the delivered status persists.

## Switching browsers or phones

A QR opens the private checkout URL. It does not connect a mobile wallet. If an in-app browser cannot find Varial, open the URL in a supported browser. Use **Resume & get help → Copy my private link** to transfer the invitation privately to your own wallet-enabled device. Keep the full fragment beginning with `#pay/`. Reconnect the same account and review the terms again. Never transfer wallet secrets. If the leader corrects the split, request the latest invitation.

Use **My orders** and verify the original receiving wallet to resume as seller. A leader who loses access should ask the seller to resend the setup link. Do not paste private URLs into bug reports.

## Record the result

Record browser and device, extension version, assigned role, which wallet prompts appeared, QR or copy method, time to settlement, any failure step, and the public testnet transaction hash. Verify the result in the wallet and the app. If payment is still being checked, preserve the original order and wait. Avoid reissuing the sale or handing over the pass until payment is confirmed.

The automated testnet checks use SDK signers. A successful real-extension and cross-device run needs separate observation.
