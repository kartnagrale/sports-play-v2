param([string]$BackupRoot = (Join-Path $env:LOCALAPPDATA 'PlayArc'))

$ErrorActionPreference = 'Stop'
$db = 'playarc-laptop-demo-db-1'
$backend = 'playarc-laptop-demo-backend-1'

function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker failed with exit code $LASTEXITCODE." }
}

if ((Invoke-Docker inspect $backend --format '{{.State.Running}}') -ne 'false') {
    throw 'Pause the auction and stop the laptop backend before taking the cutover export.'
}
if ((Invoke-Docker inspect $db --format '{{.State.Running}}') -ne 'true') {
    throw 'Start the laptop database container before taking the export.'
}
$running = Invoke-Docker exec $db sh -ec 'exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' playarc "SELECT count(*) FROM play_neml.auction_state WHERE status = 'RUNNING';"
if ("$running".Trim() -ne '0') { throw 'An auction is still running. Pause it in PlayArc before exporting.' }

$target = New-Item -ItemType Directory -Path (Join-Path $BackupRoot ('company-transfer-' + (Get-Date -Format 'yyyyMMdd-HHmmss')))
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $target.FullName /inheritance:r /grant:r "${me}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the backup directory.' }
$tempDump = "/tmp/company-transfer-$([guid]::NewGuid().ToString('N')).dump"
try {
    Invoke-Docker exec $db sh -ec 'exec pg_dump -Fc --schema=play_neml --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$1"' playarc $tempDump
    Invoke-Docker exec $db pg_restore --list $tempDump | Out-Null
    Invoke-Docker cp "${db}:${tempDump}" (Join-Path $target.FullName 'playarc.dump')
} finally {
    Invoke-Docker exec $db rm -f $tempDump
}

$databaseImage = Invoke-Docker inspect $db --format '{{.Config.Image}}'
$destination = "type=bind,source=$($target.FullName),target=/transfer"
Invoke-Docker run --rm --network none --mount 'type=volume,source=playarc-laptop-demo_player_photos,target=/photos,readonly' --mount $destination --entrypoint sh $databaseImage -ec 'tar -czf /transfer/player-photos.tar.gz -C /photos .; tar -tzf /transfer/player-photos.tar.gz >/dev/null'
Get-ChildItem -LiteralPath $target.FullName -File | Get-FileHash -Algorithm SHA256 | ForEach-Object {
    "$($_.Hash)  $([IO.Path]::GetFileName($_.Path))"
} | Set-Content -LiteralPath (Join-Path $target.FullName 'SHA256SUMS.txt') -Encoding ascii
Write-Output "Private transfer folder: $($target.FullName)"
