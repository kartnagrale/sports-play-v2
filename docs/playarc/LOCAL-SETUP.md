# Run PlayArc locally

The repository contains the application, Docker build files, schema/migrations, automatic email integration and tunnel start/stop helpers. Install Docker Desktop with Linux containers enabled. Git does not contain real passwords, Resend keys, Cloudflare connector credentials, the connector executable, database contents or uploaded photos. Those remain private runtime configuration/data.

## Restart this existing laptop

Open Docker Desktop and wait for the engine to start. Open PowerShell in the checkout containing this guide. The existing deployment checkout is `C:\Users\karti\personal_projects\sports-play-main\tmp\playarc-deployment`; the commands also work from another checkout of the same committed code.

```powershell
$private = Join-Path $env:LOCALAPPDATA 'PlayArc/laptop-demo'
docker compose --env-file "$private/demo.env" -p playarc-laptop-demo -f docker-compose.yml -f compose.playarc.yml up -d --wait --wait-timeout 240
./tools/Start-PlayArcTunnel.ps1
```

Open https://demo.playarc.tech. The gateway remains bound to loopback port 18095. The hidden connector reads its existing token from the private directory; it is not an automatically starting Windows service. Keep Docker, the connector, the laptop and its internet connection running.

After pulling source changes, add `--build` to the Compose `up` command to rebuild affected application images. Keep the same project name and private env file to retain the existing volumes. If this laptop already has its accounts, leave bootstrap disabled. Changing the bootstrap password does not reset an existing account.

## Fresh checkout or another computer

Clone the repository, open PowerShell in its root, and copy `.env.docker.example` to a protected file **outside Git**. Fill both database passwords with separate random values and `JWT_SECRET` with at least 64 random characters. For a new installation that runs only on localhost, set:

```dotenv
COMPOSE_PROJECT_NAME=playarc-local
HTTP_PORT=18095
PUBLIC_ORIGIN=http://localhost:18095
PUBLIC_SCHEME=http
AUTH_COOKIE_SECURE=false
APP_EMAIL_ENABLED=false
APP_BOOTSTRAP_ENABLED=true
APP_BOOTSTRAP_EMAIL=your-own-admin-address@example.com
APP_BOOTSTRAP_PASSWORD=CHOOSE_PRIVATELY_AT_LEAST_12_CHARACTERS
```

Supply actual private bootstrap values in that external file, not in committed source. Keep all other required database/JWT settings. These HTTP/cookie settings are only for the loopback localhost mode. They are not the settings of the existing public HTTPS deployment.

```powershell
$config = 'C:/private/playarc-local.env' # Your filled external file
docker compose --env-file $config -p playarc-local -f docker-compose.yml -f compose.playarc.yml config --quiet
docker compose --env-file $config -p playarc-local -f docker-compose.yml -f compose.playarc.yml up -d --build --wait --wait-timeout 240
```

Open http://localhost:18095 and sign in with the bootstrap credentials you chose. Docker initializes and migrates a fresh project-scoped database automatically; no manual schema application is needed for this path. Once the administrator exists, set `APP_BOOTSTRAP_ENABLED=false`, remove the bootstrap password from the external file, and recreate only the backend with the same Compose arguments and `up -d --no-deps --wait backend`.

For HTTPS plus automatic email, configure a named Cloudflare tunnel and verified Resend sender using your own accounts. Set `PUBLIC_ORIGIN` to the exact HTTPS browser origin, `PUBLIC_SCHEME=https`, `AUTH_COOKIE_SECURE=true`, and supply `APP_EMAIL_ENABLED=true`, `APP_EMAIL_API_KEY` and `APP_EMAIL_FROM` privately. Automatic setup email supports all valid account recipient addresses; no tester list is required. Authorized account creation sends its invitation automatically. Provider failures preserve the new account and expose the optional resend action.

The existing Windows helpers expect the official `cloudflared.exe` and a token-only `tunnel.token` in `%LOCALAPPDATA%/PlayArc/laptop-demo` (or their `-PrivateDirectory` override). A different computer needs its own authorized connector configuration; Git does not provision Cloudflare DNS or transfer connector secrets. See the [Cloudflare connector instructions](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/) and [current deployment report](DEPLOYMENT-STATUS.md).

## Safe shutdown

From the same checkout:

```powershell
./tools/Stop-PlayArcTunnel.ps1
$private = Join-Path $env:LOCALAPPDATA 'PlayArc/laptop-demo'
docker compose --env-file "$private/demo.env" -p playarc-laptop-demo -f docker-compose.yml -f compose.playarc.yml stop
```

After the containers stop, quit Docker Desktop and shut down Windows normally. Leave the named volumes intact. Do not run `down -v` or volume pruning against this deployment. See the existing operations guide for matched database/photo backups before upgrades.

## Optional deployment checks

The deployment probes use Node 22, the existing private `admin.credentials.json` (`email` and `password`), and, for WebSockets, the local probe dependency:

```powershell
$private = Join-Path $env:LOCALAPPDATA 'PlayArc/laptop-demo'
npm install --prefix "$private/probes" ws@8.22.2 --ignore-scripts --no-audit --no-fund
$env:PLAYARC_TEST_ORIGIN = 'https://demo.playarc.tech'
node ./tools/check-playarc-demo.mjs
```

Basic checks do not send email. `PLAYARC_TEST_LIVE_UPDATES=true` uses guarded, private synthetic deployment fixtures and can create test records. The email probes send real mail only with an explicitly supplied recipient: `PLAYARC_EMAIL_TEST_RECIPIENT` for `check-playarc-email.mjs`, or `PLAYARC_VERIFY_EMAIL` for `verify-automatic-invitations.mjs`. Read each probe before running it; their private checkpoints prevent automatic repeated sends. The latter helper targets this laptop's existing Compose/database names and uses a Gmail plus alias for its creation-only verification.

The recorded 25 focused backend tests, frontend production build/lint, and live HTTPS checks passed. Unresolved Spring and image findings still block production release; publishing this local-running code does not clear those findings or disable the CI security checks.
