param(
  [string]$PackagePath = "$PSScriptRoot\..\artifacts\ChorusGlyph.Companion.msix",
  [string]$PfxPath = "$PSScriptRoot\..\artifacts\certificates\ChorusGlyph.Development.pfx"
)

$ErrorActionPreference = 'Stop'
$signtool = 'C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\signtool.exe'
if (-not (Test-Path $signtool)) { throw 'signtool.exe was not found at the expected Windows SDK path.' }
if (-not (Test-Path $PackagePath)) { throw "Package not found: $PackagePath" }
if (-not (Test-Path $PfxPath)) { throw "PFX not found: $PfxPath" }

$password = Read-Host 'Enter the temporary PFX password' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
try {
  $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  & $signtool sign /fd SHA256 /f $PfxPath /p $plainPassword $PackagePath
  if ($LASTEXITCODE -ne 0) { throw 'signtool failed.' }
}
finally {
  if ($bstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
Write-Output "Signed package: $PackagePath"
