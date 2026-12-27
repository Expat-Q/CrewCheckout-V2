# CrewCheckout V2 deployment roles

Use separate Vercel projects and hostnames. The server decides the role. A path, invitation or wallet network selection cannot enable payments.

## Sandbox

Set `CREW_ENVIRONMENT=sandbox` on the test project before deploying this branch. Configure its own test-only Neon database, order key and cron secret. Keep the existing wallet verification and preview access controls. Never share secrets or databases across projects.

Use `/sandbox` for the wallet-free walkthrough or Stellar Testnet orders. Existing root invitation links still work on the sandbox host. The `/mainnet` page on this host is a closed preview. All payment APIs on the sandbox host are testnet only.

## Closed mainnet site

Set `CREW_ENVIRONMENT=mainnet` on a separate project. Optionally set `CREW_SANDBOX_ORIGIN` to the public HTTPS origin of the sandbox without a path, query or fragment. The return link opens a fresh sandbox page. Leave database and wallet credentials unset and disable scheduled tasks. All checkout pages show a closed screen and payment endpoints return HTTP 503. There is no live settlement adapter.

Vercel and database-backed Next.js deployments also block payments when the role is absent or invalid. Local SQLite development defaults to sandbox. The legacy Cloudflare fallback remains testnet only and should never be used as the mainnet host.

## Verify before promotion

Build with `npm run build`. Set `CHROME_PATH` to a local Chromium executable and run `node scripts/offline/isolation.mjs` and `bash scripts/offline/run.sh`. These tests use disposable local servers. After deployment, verify the two hostnames independently. Check that the mainnet host refuses API requests, including cron, and that a private sandbox invitation stays on the test host.
