# Play-Neml container deployment contract

Use the [Phase 6.5 operations guide](docs/phase-6.5/OPERATIONS.md) for environment configuration, image builds, initialization, tracked migrations, same-origin API/WebSocket routing, TLS integration, private photo storage, matched backups and safe restart/upgrade commands.

Copy [.env.docker.example](.env.docker.example) into a protected external file. Select a unique Compose project explicitly for every command. The stack requires supplied secrets, uses a restricted application database role, disables demo seeding and publishes only the loopback gateway.

The [Phase 6.5 report](docs/phase-6.5/REPORT.md) records actual container verification. Reproduce isolated checks with tools/verify-dockerization.ps1. Private generated credentials, photos and raw evidence remain Git-ignored.

For the current laptop deployment, use the [PlayArc local setup guide](docs/playarc/LOCAL-SETUP.md) and [automatic invitation guide](docs/playarc/AUTOMATIC-INVITATIONS.md).

**CVE-2026-47890 and CVE-2026-47884 remain unresolved production security blockers.** Local-demo publication does not grant production release approval. The [Phase 7 security decision](docs/phase-7/SECURITY-DECISION.md) and [PlayArc deployment report](docs/playarc/DEPLOYMENT-STATUS.md) retain the outstanding findings and operations limits.

For an existing database, apply [the cricket scoring migration](docs/sql/2026-12-13-cricket-scoring.sql) and [the auction celebration migration](docs/sql/2026-12-17-cat-celebration.sql) before starting the updated backend. Deploy the backend and frontend together to enable delivery version checks and result confirmation.
