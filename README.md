# CrewCheckout

[Open the private testnet pilot](https://crewcheckout-stellar.cloudflare-d-8369.chatgpt.site) · [Test on separate devices](docs/DEVICES.md) · [Hosted pilot details](docs/HOSTED.md)

[Deployment guide](docs/DEPLOYMENT.md) · [Phase 3 changes](docs/PHASE-3.md) · [Merchant study](docs/MERCHANT-STUDY.md) · [Testnet results](docs/TESTNET.md)

A merchant sells one group pass. A group leader divides its fixed price between two to five wallets. Each buyer reviews their share, proves control of their wallet and signs the same Stellar testnet transaction. The seller receives the full test USDC amount on success. Signing does not reserve funds. An included failed transaction can still consume a network fee.

## Try it offline

Open CrewCheckout-Preview.html in a browser and follow [the walkthrough](docs/DEMO-SCRIPT.md). The role switcher, wallet actions, quotes and receipts are simulated. Choose Try the buyer demo to begin directly as Tobi. For custom sample orders choose **Sell a group pass**. Real invitations require the server.

## Run the testnet pilot

Use Node 24.24, persistent writable storage, outbound access to Stellar testnet and a compatible Varial wallet. Use a single trusted application process. In the project directory run

```sh
npm ci
npm run build
node scripts/pilot.mjs
```

Check http://127.0.0.1:3000/api/health for readiness. The supervisor already runs the settlement checker. The worker checks evidence even when browsers close. It never resubmits a payment. Protect and back up the database and its order key together in local/. In-memory sessions and proof challenges require a fresh login after server restart. Do not use ephemeral storage, multiple app replicas or public production hosting for this pilot.

1. Open http://127.0.0.1:3000 and choose **Sell a group pass**. Use a new booking reference per sale. Connect the merchant's testnet wallet with an authorized USDC trustline and enough receiving capacity. Confirm the recipient, price and deadline. Keep the seller link private. Use order history with the same wallet to recover an existing sale.
2. Send only the leader link to the coordinator. Anyone holding it can manage invitations. The leader assigns equal or custom amounts, optionally locks each share to a known wallet, then sends each buyer their own link or QR. To pay as leader, include yourself and open your personal invite.
3. Use separate profiles on the same computer for localhost links. A phone needs a reachable secure origin. Each buyer checks the seller and destination independently, chooses USDC or an XLM quote with a spending limit, and proves wallet ownership. The first share also covers the network fee. Keep personal links private. The leader checks that everyone is online and selects Start signing. Each payer returns to the original invitation to sign within five minutes or before the order expires, whichever comes first. At least 90 seconds must remain to start.
4. Wait for verified settlement before releasing the pass. Marking delivery records a manual handoff. During review, keep the original reference and avoid replacement sales. A timeout, missing receipt or cancelled collection alone cannot rule out settlement of an already signed transaction.

## Check the build

Run `node --test tests/*.test.mjs wallet/*.test.mjs` for the offline suite. Use `npm run preview` to regenerate the HTML or `npm run dev` for development. Network demo scripts are separate, opt-in testnet exercises.

See [implementation and limitations](docs/FRONTEND.md). Earlier prototype scripts, evidence and technical notes describe previous experiments and do not establish live verification of this release.
