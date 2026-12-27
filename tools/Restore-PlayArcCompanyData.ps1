param(
    [Parameter(Mandatory)][string]$Config,
    [Parameter(Mandatory)][string]$TransferDirectory,
    [string]$Project = 'playarc-company'
)

$ErrorActionPreference = 'Stop'
if ($Project -eq 'playarc-laptop-demo') { throw 'Use a new company Compose project.' }
$repo = Split-Path -Parent $PSScriptRoot
$configPath = (Resolve-Path -LiteralPath $Config).ProviderPath
$transfer = (Resolve-Path -LiteralPath $TransferDirectory).ProviderPath
$compose = @('compose', '--project-directory', $repo, '--env-file', $configPath, '-p', $Project,
    '-f', (Join-Path $repo 'docker-compose.yml'), '-f', (Join-Path $repo 'compose.playarc.yml'))

function Invoke-Compose {
    & docker @compose @args
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed with exit code $LASTEXITCODE." }
}

$manifest = Get-Content -LiteralPath (Join-Path $transfer 'SHA256SUMS.txt')
foreach ($file in @('playarc.dump', 'player-photos.tar.gz')) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $transfer $file) -Algorithm SHA256).Hash
    if ($manifest -notcontains "$hash  $file") { throw "Checksum mismatch for $file." }
}

$running = Invoke-Compose ps --status running --services
if ($running | Where-Object { $_ -in @('backend', 'frontend', 'gateway') }) {
    throw 'Stop the company backend, frontend and gateway before importing.'
}

Invoke-Compose up -d --build --wait --wait-timeout 240 db
$guard = 'SELECT (SELECT count(*) FROM play_neml.users) + (SELECT count(*) FROM play_neml.championships);'
$rows = Invoke-Compose exec -T db sh -ec 'exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' playarc $guard
if ("$rows".Trim() -ne '0') { throw 'The target already has users or championships. Use a fresh company project.' }

$photoCheck = 'test -z "$(ls -A /app/var/player-photos)"; tar -tzf /transfer/player-photos.tar.gz >/dev/null'
Invoke-Compose run --rm --no-deps --build --volume "${transfer}:/transfer:ro" --entrypoint sh backend -ec $photoCheck

$remoteDump = '/tmp/playarc-company-restore.dump'
Invoke-Compose cp (Join-Path $transfer 'playarc.dump') "db:${remoteDump}"
try {
    Invoke-Compose exec -T db sh -ec 'exec pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$1"' playarc $remoteDump
} finally {
    Invoke-Compose exec -T db rm -f $remoteDump
}

Invoke-Compose run --rm --no-deps --volume "${transfer}:/transfer:ro" --entrypoint sh backend -ec 'tar -xzf /transfer/player-photos.tar.gz --no-same-owner -C /app/var/player-photos'
Invoke-Compose run --rm --no-deps migrate
Write-Output 'PlayArc data restored. Start the stack with the same project and configuration.'
