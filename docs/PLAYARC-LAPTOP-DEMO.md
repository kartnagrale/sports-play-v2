# PlayArc laptop demo

**Current deployment status (2026-11-11):** the laptop demo is live at `https://demo.playarc.tech`, routed to local port **18095**. Account creation now automatically emails administrators and captains, without a tester-recipient list; see [automatic invitations](playarc/AUTOMATIC-INVITATIONS.md). See [the deployment report](playarc/DEPLOYMENT-STATUS.md) for completed HTTPS/email/WebSocket checks, private connector restart instructions and remaining release blockers. The preparation notes below describe the earlier session and its then-current limitations.

Prepared from GitHub main `7ef6f07abe1bc44fb4a99d9b9c2e92fc23272e59`, verified through the GitHub connector on 2026-11-11. Shell Git network access and writes to the original Git metadata are unavailable in this execution session. The original checkout remains unchanged. This is an isolated source copy, not a Git branch or a deployed portal.

## Cost and topology

The laptop runs the existing Docker stack. A named Cloudflare Tunnel routes `https://demo.playarc.tech` to `http://localhost:8080`. Keep the base gateway loopback binding; do not expose PostgreSQL, backend or frontend ports to the router. Website, API and WebSocket traffic share this one origin. No static IP or router port forwarding is needed. The domain can remain registered at Namify while its authoritative nameservers are moved to Cloudflare's free DNS plan. Preserve all existing DNS records when doing so.

Cloudflare Tunnel and Resend's free allowance avoid a hosting subscription for a small demo. Electricity, internet and domain renewals still cost money. Laptop sleep, shutdown, Docker termination, outages or Windows restarts take the portal offline. Start with a small invited group; no concurrent-user capacity is certified. Use a named tunnel with the domain rather than a temporary Quick Tunnel address.

## Email behavior

New **Send setup email** buttons appear after provisioning a championship administrator or captain. They call an authenticated, tenant-authorized endpoint; there is no arbitrary recipient/body API. Existing provisioning and external message_tracker notification behavior are retained. This integration does not consume the message_tracker queue, send SMS, add password reset, or send fixture/certificate messages.

Sending first checks that email is enabled and the account address appears in the exact tester list. It then uses the existing transactionally issued, expiring single-use activation link. Its fragment keeps the token out of HTTP request paths. The backend stores the existing token hash, not the raw link, and sends the email only after the issuance transaction completes. The token necessarily passes through the email provider and recipient inbox. Disable provider click/open tracking for these security-sensitive messages.

Each click replaces previous setup links. The UI updates the manual link even when the provider fails. ACCEPTED means the provider returned a message ID, not that the message reached the inbox. Failure/timeout is shown as unconfirmed; check the provider dashboard before retrying. There is no automatic retry or durable email worker. If the HTTP response to the browser is lost, the previous displayed link may be invalid; retry to obtain a new link. Never publish setup links, email API credentials or room codes in logs/evidence. Existing queued notices remain notices only; do not run an additional consumer that sends duplicate setup messages.

## Account and DNS steps

1. Create/sign into personal Cloudflare and Resend accounts.
2. Add playarc.tech on Cloudflare's Free plan, copy existing DNS records, and set the two assigned nameservers in Namify. Keep registration at Namify. Wait for Cloudflare to mark the zone active.
3. Add the sending domain in Resend, copy its exact SPF/DKIM and required verification records into authoritative DNS, and add an appropriate DMARC record. Do not replace unrelated MX records or create multiple SPF records at the same hostname. Verify the domain. Use a verified sender such as `PlayArc <notifications@playarc.tech>`.
4. Create a sending-only Resend API key scoped to the verified domain. Put it directly into a private ignored env file. Do not paste secrets into chat or commit them.
5. Create a named tunnel in Cloudflare, run its connector on Windows, and add a published hostname `demo.playarc.tech` targeting HTTP `localhost:8080`. Keep the connector token private. Do not publish the hostname until the local checks and release issues below are addressed.

References: https://developers.cloudflare.com/tunnel/get-started/ ; https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/ ; https://resend.com/docs/dashboard/domains/introduction ; https://resend.com/pricing

## Local configuration and start

Use the existing `.env.docker.example` as the starting point for an ignored private file, e.g. `.env.playarc`. Generate distinct database owner/app passwords and a long random JWT secret. Add or set:

```dotenv
COMPOSE_PROJECT_NAME=playarc-demo
PUBLIC_ORIGIN=https://demo.playarc.tech
PUBLIC_SCHEME=https
HTTP_PORT=8080
AUTH_COOKIE_SECURE=true
APP_EMAIL_ENABLED=true
APP_EMAIL_API_KEY=REPLACE_PRIVATELY
APP_EMAIL_FROM=PlayArc <notifications@playarc.tech>
```

Retain the other required settings from the example. Bootstrap an administrator using the documented existing bootstrap flow; disable bootstrap after first use. Never reuse public seeded demo passwords. The overlay gives only the backend outbound network access needed for Resend; database/application networks remain internal.

```powershell
docker compose --env-file .env.playarc -p playarc-demo -f docker-compose.yml -f compose.playarc.yml config --quiet
docker compose --env-file .env.playarc -p playarc-demo -f docker-compose.yml -f compose.playarc.yml up -d --build
```

Do not print resolved Compose config when secrets are present. Back up database and photos using existing operations guidance. Do not run `down -v` against a stack whose data you want to retain. Configure laptop sleep and connector/Docker restart behavior deliberately; those machine settings were not changed here.

## Required verification before sharing

- Address the retained security findings in docs/phase-7/SECURITY-DECISION.md and rebuild/rescan affected images. The repository's release assessment is still blocked; this change does not clear it.
- Start the isolated Compose project and verify health, migrations, persistence and private photo access without touching existing volumes.
- Verify HTTPS login, Secure cookies, CSRF checks, exact origins and multi-browser auction WebSocket updates through the real hostname.
- Provision a tester admin and captain, send each invitation, check receipt and activate. Verify used/expired links fail, non-testers are blocked and cross-tenant/unauthorized sends fail.
- Test a provider rejection and ensure the UI shows failure and the updated manual link remains usable. Check provider dashboard for delivery/bounces without exporting private message payloads.

Runtime Docker access, real delivery, domain DNS and public deployment could not be exercised in this restricted session. No provider credentials have been supplied and no real email was sent.

## Verification completed in this session

- Java 17 compilation and 16 targeted tests passed: Resend payload/provider failures/recipient restrictions, setup orchestration, authenticated endpoint/CSRF restrictions, existing token activation and notification secrecy.
- Frontend TypeScript check and full source ESLint check passed using the latest worktree's locally installed dependency versions copied into this isolated source tree.
- Production frontend build was attempted and failed: fonts.googleapis.com could not be resolved and the sandbox denied creation of a generated `.next-local` output directory. No successful production build is claimed.
- Patch applicability was checked against the exact baseline files. No Git branch, commit, push or merge was made. Apply the accompanying patch only in a clean checkout of the verified baseline, then repeat the build and runtime checks with normal Docker/network access.
