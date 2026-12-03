param(
  [string]$CertificatePath = "$PSScriptRoot\..\artifacts\certificates\ChorusGlyph.Development.cer",
  [ValidateSet('Cert:\CurrentUser\TrustedPeople', 'Cert:\CurrentUser\Root')]
  [string]$StoreLocation = 'Cert:\CurrentUser\TrustedPeople',
  [switch]$ConfirmTrust
)

$ErrorActionPreference = 'Stop'
if (-not $ConfirmTrust) { throw 'Refusing to import a certificate without explicit -ConfirmTrust confirmation.' }
if (-not (Test-Path -LiteralPath $CertificatePath)) { throw "Certificate not found: $CertificatePath" }

$certificate = Get-PfxCertificate -FilePath $CertificatePath
if ($certificate.Subject -ne 'CN=ChorusGlyph Development') { throw 'Certificate subject does not match the ChorusGlyph development certificate.' }
Import-Certificate -FilePath $CertificatePath -CertStoreLocation $StoreLocation | Out-Null
Write-Output "Trusted for the current user in $($StoreLocation): $($certificate.Subject)"
Write-Output "Expiry: $($certificate.NotAfter.ToUniversalTime().ToString('u'))"
Write-Output 'LocalMachine\Root was not modified.'
