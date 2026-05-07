# Smoke: POST /sandbox/reset (requires a valid aproof_session cookie from POST /sandbox/session).
# Run APROOF on port 3000 (or set BASE). Session cookie line must be pasted from browser devtools or prior sign-in.
#
# Example (PowerShell) after copying COOKIE value of document.cookie for aproof_session:
#   $env:BASE = "http://127.0.0.1:3000"
#   $env:COOKIE = "aproof_session=YOUR_TOKEN"
#   .\scripts\sandbox-reset-smoke.ps1

param(
  [string]$Base = "",
  [string]$Cookie = ""
)

if ($Base.Trim().Length -eq 0) { $Base = $env:BASE }
if ($Base.Trim().Length -eq 0) { $Base = "http://127.0.0.1:3000" }
if ($Cookie.Trim().Length -eq 0) { $Cookie = $env:COOKIE }
if ($Cookie.Trim().Length -eq 0) {
  Write-Warning "COOKIE empty — requests will fail with 401 unless APROOF allows unauthenticated /sandbox/reset (it does not)."
}

$ErrorActionPreference = "Stop"
$headers = @{ "Content-Type" = "application/json" }
if ($Cookie.Trim().Length -gt 0) {
  $headers["Cookie"] = $Cookie
}

function Post-Reset($bodyObj) {
  $json = $bodyObj | ConvertTo-Json -Compress
  Invoke-RestMethod -Uri "$Base/sandbox/reset" -Method Post -Headers $headers -Body $json
}

Write-Host "POST prepare_only (workspace reset)…"
Post-Reset @{ template = "qvac_sandbox_demo"; demo_action = "prepare_only" } | Out-Null
Write-Host "OK prepare_only"

Write-Host "POST clean_proof…"
Post-Reset @{ template = "qvac_sandbox_demo"; demo_action = "clean_proof" } | Out-Null
Write-Host "OK clean_proof"

Write-Host "POST failure_proof…"
Post-Reset @{ template = "qvac_sandbox_demo"; demo_action = "failure_proof" } | Out-Null
Write-Host "OK failure_proof"

Write-Host "All sandbox reset smoke calls completed (HTTP 2xx from Invoke-RestMethod)."
