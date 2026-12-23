# Verify CrewCheckout in 90 seconds

Start from the downloaded project folder. No credentials, extensions or real funds are required. GitHub displays the HTML source, so open the files locally after unzipping.

| Elapsed | Action | What to check |
| --- | --- | --- |
| 0–20 s | Open [the evidence viewer](judge/Proof.html). | Two different accounts pay one seller. Tobi spends 2.8825897 XLM below his cap of 4. Merchant ends with 10 test USDC. |
| 20–45 s | Choose **See the separate failure**. | Three operations with self-issued CREWUSD failed together. A buyer kept 20 and the seller received zero. Fees still applied. |
| 45–75 s | Open [the practice checkout](judge/CrewCheckout.html). Select **Try the buyer demo**, **Get sample quote**, then **Simulate a price above my limit**. | Tobi is short 0.1 XLM. The join button is disabled. This is a local simulation. |
| 75–90 s | Switch to **Pay in USDC** or increase the sample limit. | The price warning clears. The demo uses fictional funds. No payment is sent. |

**Watch the product** in the [captioned film](judge/CrewCheckout-Demo.mp4). Jump to 00:25 for invitations, 00:53 for separate signatures, 01:07 for settlement, 01:30 for the failure and 01:43 for how it works. [Transcript](docs/DEMO-SCRIPT.md) · [Thumbnail](judge/Thumbnail.jpg).

## Check independently in five minutes

1. Read the [transaction operations](https://horizon-testnet.stellar.org/transactions/c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4/operations). Compare the two different senders, one recipient, issuer, outputs and maximum to the [saved run](docs/filmed-run.json).
2. Inspect the [failed transaction](https://horizon-testnet.stellar.org/transactions/6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0). Match the result XDR against the [record with before and after balances](evidence/depth-G7JHQ7H3L5.json).
3. With Node 24.24, run the read-only check. The first command works offline without dependencies. The second reads public Horizon records. If Horizon is unavailable or testnet resets, the saved checks alone cannot independently establish inclusion.

```sh
node scripts/proof.mjs
node scripts/proof.mjs --live
```

## Reproduce from source

Use Node 24.24.0 and npm 11.21.3. No secrets are required. Run from the repository root on a machine with persistent storage.

```sh
npm ci
node --test tests/*.test.mjs wallet/*.test.mjs
npm run build
npm run test:edge
npm run pilot
```

Expect 62 passing tests, a successful Next build, and a Worker test which deliberately logs a simulated timeout before reporting success. Visit [the app](http://127.0.0.1:3000) and [health](http://127.0.0.1:3000/api/health). Stop the pilot with Ctrl+C. To regenerate the single-file simulation, run `npm run preview` and open the generated `CrewCheckout-Preview.html`.

### Optional browser tests

After the build, set `CHROME_PATH` to your absolute Chromium executable. The first exercise uses an offline provider. The second **creates disposable testnet accounts and submits testnet transactions**. Use only a trusted local build, with Bash, Chromium and outbound access to Friendbot and Horizon. Do not supply seeds.

```sh
export CHROME_PATH=/usr/bin/chromium
bash scripts/offline/run.sh
bash scripts/run-testnet.sh
```

Expect two distinct signer sessions, a shared transaction hash, exact 10 test USDC merchant credit, both receipts and delivery state after reload. Fresh hashes, accounts and exchange rates vary. The test needs available liquidity within its caps. A faucet outage, stale quote or network timeout is inconclusive. Check the original hash before any retry. For an installed wallet trial, use [the device plan](docs/DEVICES.md). The hosted instance is private.
