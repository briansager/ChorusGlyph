param(
  [int]$ValidityDays = 30,
  [string]$OutputDirectory = "$PSScriptRoot\..\artifacts\certificates",
  [switch]$ConfirmCreate
)

$ErrorActionPreference = 'Stop'
if (-not $ConfirmCreate) { throw 'Refusing to create a certificate without explicit -ConfirmCreate confirmation.' }
if ($ValidityDays -lt 1 -or $ValidityDays -gt 90) { throw 'ValidityDays must be between 1 and 90.' }

$subject = 'CN=ChorusGlyph Development'
$outputPath = [IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $outputPath | Out-Null

$certificate = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject $subject `
  -FriendlyName 'ChorusGlyph local MSIX test certificate' `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -KeyExportPolicy Exportable `
  -NotAfter (Get-Date).AddDays($ValidityDays)

$publicPath = Join-Path $outputPath 'ChorusGlyph.Development.cer'
$privatePath = Join-Path $outputPath 'ChorusGlyph.Development.pfx'
Export-Certificate -Cert $certificate -FilePath $publicPath | Out-Null
$password = Read-Host 'Enter a password for the temporary PFX' -AsSecureString
Export-PfxCertificate -Cert $certificate -FilePath $privatePath -Password $password | Out-Null

Write-Output "Subject: $($certificate.Subject)"
Write-Output "Thumbprint: $($certificate.Thumbprint)"
Write-Output "Expires: $($certificate.NotAfter.ToUniversalTime().ToString('u'))"
Write-Output "Public certificate: $publicPath"
Write-Output "Private PFX (ignored): $privatePath"
