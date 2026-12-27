param([string]$PrivateDirectory = "$env:LOCALAPPDATA/PlayArc/laptop-demo")
$ErrorActionPreference = 'Stop'
$pidFile = Join-Path $PrivateDirectory 'tunnel.pid'
if (!(Test-Path -LiteralPath $pidFile)) {
    Write-Output 'No recorded PlayArc tunnel process.'
    return
}
$connectorPid = [int](Get-Content -LiteralPath $pidFile)
$existing = Get-Process -Id $connectorPid -ErrorAction SilentlyContinue
if ($existing) {
    $executable = (Resolve-Path -LiteralPath (Join-Path $PrivateDirectory 'cloudflared.exe')).ProviderPath
    if ($existing.Path -ne $executable) {
        throw 'The recorded process is not the PlayArc connector. Nothing was stopped.'
    }
    Stop-Process -Id $connectorPid
    Wait-Process -Id $connectorPid -Timeout 15 -ErrorAction SilentlyContinue
}
Remove-Item -LiteralPath $pidFile
Write-Output 'PlayArc tunnel stopped. Its credential and DNS route are preserved.'
