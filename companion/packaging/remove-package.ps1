$ErrorActionPreference = 'Stop'
$packages = @(Get-AppxPackage -Name 'ChorusGlyph.Companion' -ErrorAction SilentlyContinue)
if ($packages.Count -eq 0) {
  Write-Output 'ChorusGlyph.Companion is not installed for the current user.'
  exit 0
}
$packages | Remove-AppxPackage
Write-Output 'Removed ChorusGlyph.Companion for the current user.'
