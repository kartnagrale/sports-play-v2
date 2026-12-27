param([string]$PrivateDirectory = "$env:LOCALAPPDATA/PlayArc/laptop-demo")
$ErrorActionPreference = 'Stop'
$executable = Join-Path $PrivateDirectory 'cloudflared.exe'
$tokenFile = Join-Path $PrivateDirectory 'tunnel.token'
if (!(Test-Path -LiteralPath $executable) -or !(Test-Path -LiteralPath $tokenFile)) {
    throw 'The private Cloudflare connector executable or credential is missing.'
}
$executable = (Resolve-Path -LiteralPath $executable).ProviderPath
$tokenFile = (Resolve-Path -LiteralPath $tokenFile).ProviderPath
$pidFile = Join-Path $PrivateDirectory 'tunnel.pid'
if (Test-Path -LiteralPath $pidFile) {
    $connectorPid = [int](Get-Content -LiteralPath $pidFile)
    $existing = Get-Process -Id $connectorPid -ErrorAction SilentlyContinue
    if ($existing -and $existing.Path -eq $executable) {
        Write-Output 'PlayArc tunnel is already running.'
        return
    }
}
$connector = Start-Process -FilePath $executable -ArgumentList @('tunnel', '--no-autoupdate', 'run', '--token-file', "`"$tokenFile`"") -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PrivateDirectory 'tunnel.stdout.log') -RedirectStandardError (Join-Path $PrivateDirectory 'tunnel.stderr.log') -PassThru
$connector.Id | Set-Content -LiteralPath $pidFile
Write-Output 'PlayArc tunnel started. Check HTTPS health and Cloudflare status before sharing.'
