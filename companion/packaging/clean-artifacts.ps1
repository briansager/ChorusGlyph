$ErrorActionPreference = 'Stop'
$artifacts = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\artifacts'))
if (Test-Path -LiteralPath $artifacts) {
  Remove-Item -LiteralPath $artifacts -Recurse -Force
  Write-Output "Removed generated companion artifacts: $artifacts"
}
else {
  Write-Output 'No generated companion artifacts were present.'
}
