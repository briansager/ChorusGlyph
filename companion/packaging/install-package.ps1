param(
  [string]$PackagePath = "$PSScriptRoot\..\artifacts\ChorusGlyph.Companion.msix"
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $PackagePath)) { throw "Package not found: $PackagePath" }
Add-AppxPackage -Path (Resolve-Path -LiteralPath $PackagePath)
Write-Output 'Installed ChorusGlyph.Companion for the current user.'
