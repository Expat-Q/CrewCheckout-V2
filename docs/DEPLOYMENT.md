# Private Stellar testnet pilot

Use one application instance on a trusted host with a persistent local filesystem. The Node supervisor starts Next.js and runs the reconciliation loop from the same working directory. It checks pending transactions without resubmitting them. Do not start an extra reconciliation service, autoscale, run overlapping releases or use ephemeral serverless functions for this deployment. Sessions, challenges and request budgets live in one process. This pilot has no mainnet configuration.

## Start locally

With Node 24.24 and npm, from the project root run

```sh
npm ci
node --test tests/*.test.mjs wallet/*.test.mjs
npm run build
node scripts/pilot.mjs
```

Use a separate terminal to check `curl -fsS http://127.0.0.1:3000/api/health`. The supervisor defaults to loopback port 3000. Set PORT to change the port. Keep the working directory stable across starts. The application creates local/crew.sqlite and local/crew.sqlite.order-key on first use. Protect local/ with host disk encryption and owner-only access. The wallet extension remains in the browser. The server needs outbound HTTPS access to horizon-testnet.stellar.org. No seed phrase or private wallet key belongs on the server.

## Container option

Use a Linux host with Docker Engine, Compose v2 and access to the image and npm registries. The build context excludes the local database, wallet test scripts, browser test keys, saved evidence, environment files and local build outputs. The process runs as the unprivileged node user. Compose publishes only the host loopback port. The Docker image binds all interfaces inside its container, so do not use host networking or an unrestricted port mapping.

```sh
docker compose config --quiet
docker compose build --pull
docker compose up -d --wait
docker compose ps
curl -fsS http://127.0.0.1:3000/api/health
```

The named volume crewcheckout-pilot-state is mounted at /app/local. Preserve this volume across rebuilds. Never use `docker compose down -v` on a pilot with data. An empty volume starts a new database. Confirm the expected volume and a known order before reopening an existing pilot. Keep the old image ID and a tested snapshot before changing releases. Containers do not migrate existing host orders automatically.

After the initial successful start, set `CREW_REQUIRE_EXISTING=1` in the host environment for **every subsequent deployment**. Compose forwards the flag. A missing volume or missing key will then stop startup instead of silently initializing an empty pilot. Each supervisor takes an exclusive SQLite lock in local/supervisor.sqlite for its lifetime. Concurrent supervisors on the same volume fail startup. This does not coordinate separate volumes or plain Next processes. Never copy lock files into a backup.

## Optional HTTPS profile

For a single Linux host without an existing proxy, the Compose `https` profile includes Caddy, a shared pilot password, and persistent TLS storage. Configure a DNS hostname pointing to this host. Allow TCP ports 80 and 443. Keep 3000 bound only to loopback. Check the plain pilot locally and verify the volume first.

Generate a unique, long password in your password manager. Run `docker run --rm -it caddy:2-alpine caddy hash-password` and enter it interactively. Put only the resulting bcrypt hash in CREW_PASSWORD_HASH. The following example uses Bash and expects an initialized pilot volume.

```sh
export CREW_DOMAIN=checkout.example.com
export CREW_REQUIRE_EXISTING=1
read -r -s -p 'Paste bcrypt hash: ' CREW_PASSWORD_HASH
export CREW_PASSWORD_HASH
docker compose --profile https up -d --wait
curl --silent --output /dev/null --write-out '%{http_code}\n' "https://$CREW_DOMAIN/api/health"
curl --fail --user pilot "https://$CREW_DOMAIN/api/health"
```

Replace the example hostname. Keep these settings in your hosting service's private environment for future deployments. Missing or malformed settings block proxy startup. Allow time for certificate issuance and check `docker compose logs https` if needed. Verify an unauthenticated request receives 401, then enter the password when curl prompts and verify the ready flag. Use the same hostname on every device. Sign in with username `pilot` in the same browser before opening the complete invitation link. Give credentials only to invited testers, separately from the invitation. Rotate the password after testing. This shared access gate does not identify a buyer. Every payer still proves control of a distinct test wallet. To take the HTTPS endpoint offline while retaining local access, stop the proxy with `docker compose --profile https stop https`.

## Existing HTTPS proxy

For more than one device, use one stable HTTPS hostname behind a trusted reverse proxy. Restrict ingress to the invited pilot group through a private network or access gateway. Terminate TLS with a valid certificate, allow only the configured hostname, preserve the original Host including any external port, forward the original Origin and set X-Forwarded-Proto to https. Never cache API responses. Route all requests to the same process. Keep the page fragment intact through login or redirects, as role links depend on it. Keep links out of analytics, logs, error reports and public channels. Anyone holding the leader link can manage invitations. Seller names remain self-reported.

Check the seller, leader and two separate wallet sessions on the intended devices. Verify wallet verification prompts, a new leader link, private invites, explicit signing start and receipt reconciliation before marking delivery. Follow docs/PHASE-2.md for the offline smoke test. A passing HTTP health check alone does not verify wallet compatibility or ledger availability.

## Operations

A healthy supervisor returns HTTP 200 and a ready flag after its first sweep. A missing database, missing or incorrectly sized key, or a worker heartbeat older than 90 seconds returns 503. Plain `npm start` lacks the supervisor signal and reports 503. Startup runs SQLite quick_check and verifies the key against an existing order when one is available. A sweep runs about five seconds after its predecessor finishes. Slow ledger calls can delay the next heartbeat. Monitor disk space, clock synchronization, health, process exits, provider downtime and the counts logged as reconciliation errors or escalations. Docker health status alone does not restart an unhealthy container.

On a fault, suspend new sales and delivery. Inspect the service logs and original transaction status before recovery. An unresolved payment can settle later. Never collect a replacement payment based solely on a timeout. Send SIGTERM to stop both processes, or use `docker compose stop`. Wait for shutdown before replacing a release. A forced shutdown can leave work for the next sweep. Reconnect the original wallet after restart.

## Snapshots and recovery

Choose an unused private snapshot directory outside this project. In a direct Node deployment, run `node scripts/snapshot.mjs ../crew-backup-001`. For Compose, this example uses a unique temporary path inside the running container.

```sh
umask 077
backup="crew-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir "../$backup" &&
docker compose exec -T pilot node scripts/snapshot.mjs "/tmp/$backup" &&
docker compose cp "pilot:/tmp/$backup/." "../$backup/"
```

Confirm that the host copy contains both crew.sqlite and crew.sqlite.order-key. Store both together in encrypted private storage. Remove the temporary container copy after verifying the host backup. Schedule backups before upgrades and at a frequency appropriate to the pilot. Periodically rehearse a restore with disposable test orders.

1. Block incoming requests and stop the supervisor. Preserve all original files, including any WAL files, separately. Never overwrite a live database.
2. Restore the snapshot pair into a clean local/ directory or an empty replacement named volume mounted at /app/local. Use mode 0700 on the directory and 0600 on both files, owned by the runtime user. Do not copy old WAL, SHM or heartbeat files.
3. Start one instance privately and verify readiness and a known order using its original merchant wallet. Reconcile both pending orders and any bookings created after the snapshot using independent records. Only then allow new collections and deliveries.
4. If recovery fails, keep ingress blocked and preserve both sets of files for investigation. Restore a matching application version and known-good pair. Do not regenerate a lost key for an existing order database.

## Release boundary

The production-mode Node supervisor was exercised in an isolated local workspace with a synthetic order, restart, stale worker signal, recovery and wrong-key rejection. A local test TLS proxy forwarded a same-origin API request and received a Secure cookie. A mismatched Origin received 403. Tests also covered the exclusive lock, empty database rejection, missing-volume mode and Compose proxy environment validation. Docker and Caddy were unavailable in that environment. Build and run the actual image, check volume persistence across recreation, test TLS and verify independently operated wallets before opening the pilot. Public rollout still requires shared coordination, operational alerting, a retention policy, stronger access controls, merchant identity checks and review of delivery and refund procedures.
