param(
  [string]$Thumbprint,
  [switch]$ConfirmRemove
)

$ErrorActionPreference = 'Stop'
if (-not $ConfirmRemove) { throw 'Refusing to remove certificates without explicit -ConfirmRemove confirmation.' }
if ([string]::IsNullOrWhiteSpace($Thumbprint)) { throw 'Supply the certificate thumbprint printed by create-dev-certificate.ps1.' }

$normalized = $Thumbprint.Replace(' ', '').ToUpperInvariant()
foreach ($store in @('Cert:\CurrentUser\My', 'Cert:\CurrentUser\TrustedPeople', 'Cert:\CurrentUser\Root')) {
  Get-ChildItem $store | Where-Object { $_.Thumbprint -eq $normalized } | Remove-Item -Force -ErrorAction SilentlyContinue
}
Write-Output "Removed certificate $normalized from current-user stores where present."
Write-Output 'LocalMachine\Root was not modified.'
