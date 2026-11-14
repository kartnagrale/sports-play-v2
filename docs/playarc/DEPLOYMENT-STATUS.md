# PlayArc laptop deployment — 2026-11-11

Live demo: **https://demo.playarc.tech**. Production release remains **BLOCKED**.

**Email behavior updated:** account provisioning now automatically sends the setup email to any valid account recipient. The earlier tester list and manual-first-send behavior described in this historical verification have been removed. See [automatic invitations](AUTOMATIC-INVITATIONS.md) for the current contract and verification.

## Deployment

The existing `feature/playarc-laptop-demo` checkout and Compose project `playarc-laptop-demo` are retained. Cloudflare tunnel `playarc-laptop-demo` (`45eb22d2-233b-4c17-829c-f5d9ad5135bb`) is connected from Windows and routes the published hostname to `http://localhost:18095`. Cloudflare created the matching proxied CNAME. API, application and WebSocket traffic share the HTTPS origin.

The connector runs as a hidden user process. It is **not installed as an automatically starting Windows service**. Laptop shutdown, sleep or logout can interrupt availability. After restarting Docker and confirming local health, run `tools/Start-PlayArcTunnel.ps1` from this checkout. Its executable, token, process ID and logs are under `%LOCALAPPDATA%/PlayArc/laptop-demo`, outside Git. The helper avoids starting a duplicate recorded process. DNS remains configured when the connector stops.

Original database passwords, JWT secret, administrator credentials and email settings were not changed. Neither existing application volume was removed or replaced. Only the gateway container was rebuilt and recreated. The new connector credential is stored privately with restricted filesystem access. No commit, push or merge was performed.

## Verified behavior

- Real HTTPS administrator login and authenticated session requests succeed; login returns no bearer token in the response body. The authentication cookie has Secure, HttpOnly and SameSite=Lax flags. Anonymous sessions and requests missing CSRF tokens are rejected.
- The configured WebSocket origin upgrades successfully. Anonymous STOMP connections are rejected; authenticated connections succeed. Two separate clients received the same committed test-auction state event through HTTPS. This is two-client protocol evidence, not a claim that every browser/sport UI journey was tested. The test-auction status was restored and its synthetic session revoked.
- Non-allowlisted recipients and cross-tenant email sends were rejected. A new synthetic account activated successfully and its consumed setup token was rejected on reuse. Existing account passwords were preserved.
- Resend accepted exactly one setup email to the existing non-bootstrap allowlisted tester. The user confirmed inbox receipt and reported successful setup. The database check still showed this invited account inactive with no consumed invitation, so **that specific inbox-to-activation journey remains unconfirmed**. The link was not reissued or resent, and its password was not changed by the agent.
- All 12 targeted tests in `ResendMailSenderTest`, `SetupEmailControllerTest` and `SetupEmailSecurityTest` passed in an isolated Maven container. These cover provider failure handling, recipient restrictions and authenticated/CSRF endpoint protections.

The first extended connection test exposed an intermittent 502 response from the tunnel for a backend foreign-origin rejection. The gateway now checks the operator-configured exact origin before proxying `/ws`; the repeated HTTPS test returned 403 while legitimate connections and live state delivery passed. Spring retains its independent origin and authorization checks. The gateway's default missing-Origin behavior is preserved for non-browser clients; STOMP authentication remains required.

Evidence: [HTTPS checks](evidence/https-smoke.json), [initial activation and live-state journey](evidence/initial-live-journey.json), [email result](evidence/email-smoke.json), and [OS scan inventory](evidence/os-security-inventory.json). The initial journey intentionally retains its failed edge-response assertion; the later HTTPS report records the gateway fix. Private links, passwords, recipient addresses and provider payloads are excluded from these records.

The test harness leaves two clearly named private test championships and their accounts for inspection. `PlayArc HTTPS email verification` belongs to the invited tester. `PlayArc WebSocket verification` contains only synthetic connection-test data. No pre-existing tenant was repurposed. The WebSocket harness requires the local `ws` probe dependency under the private deployment directory.

## Release findings

The running backend JAR was inspected: Boot **3.5.16**, `spring-webmvc` **6.2.19** and `spring-core` **6.2.19**. Both previously documented Spring findings remain unresolved: CVE-2026-47890 and CVE-2026-47884. Official advisories still identify Framework 7.0.9 OSS or compatible licensed 6.2.20 Enterprise patches as fixes. No unsupported Spring 7 override was mixed into Boot 3, and no Enterprise entitlement was assumed. Source evidence of absent SSE view-fragment and XSLT rendering paths does not remove the package findings or grant risk acceptance. See [the retained security decision](../phase-7/SECURITY-DECISION.md).

Fresh Trivy **OS-only** scans cover all four deployed runtime image tags. The inventory records exact image IDs, package versions, severities and available fixes. The attempted full backend scan required a roughly 952 MiB Java advisory database download; it was stopped and replaced with the narrower OS scan. Therefore no refreshed Java/Node/JDK scan or full release clearance is claimed. The historical Phase 7 complete inventory remains relevant, with its age and scope limits.

The gateway image received compatible Alpine maintenance updates, including Brotli 1.2.1-r0, curl 8.23.0-r0 and Expat 2.10.0-r0. Its rebuilt image's OS rescan reports zero findings, down from one critical and eleven high findings. The final 20 HTTPS assertions and Nginx configuration validation passed after this rebuild; all four application containers are healthy.

| Deployed image | Critical OS findings | High OS findings |
| --- | ---: | ---: |
| Backend | 0 | 2 |
| Frontend | 1 | 36 |
| PostgreSQL | 0 | 18 |
| Gateway, patched | 0 | 0 |

The backend's two high package matches are apt/libapt CVE-2026-109518, with an available compatible package patch. The frontend critical zlib1g CVE-2023-45853 has no fixed version in this scan; applicability still needs owner review. PostgreSQL has available system-library maintenance fixes. These counts exclude the retained Spring application findings. Remaining image findings are retained without suppression. Other image package updates, a coordinated supported Spring fix, full rescans and regression checks remain release work. No security-owner approval or time-limited risk acceptance is inferred from the user's authorization to expose this demo.

## Rechecking

Use the private env file at `%LOCALAPPDATA%/PlayArc/laptop-demo/demo.env` with the explicit project and both Compose files. Do not print resolved Compose configuration. Never run `down -v` for this project.

`tools/check-playarc-demo.mjs` performs session and connection checks. Set `PLAYARC_TEST_ORIGIN=https://demo.playarc.tech`; optionally set `PLAYARC_TEST_LIVE_UPDATES=true` to exercise only its guarded synthetic tenant. `tools/check-playarc-email.mjs` retains its private send-attempt record and will not automatically send a second invitation. Provider rejection is tested with mocks rather than replacing live credentials.

Before broad sharing or a production release, reconcile the invited tester's activation, address remaining image and Spring findings, complete the wider browser/sport regression and operational approval gates, and configure deliberate connector restart/backup/monitoring procedures. This session does not certify capacity or off-host recovery.
