param(
  [string]$Configuration = 'Release',
  [string]$Runtime = 'win-x64'
)

$ErrorActionPreference = 'Stop'
$companionRoot = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent $companionRoot
$project = Join-Path $companionRoot 'src\ChorusGlyph.Companion\ChorusGlyph.Companion.csproj'
$staging = Join-Path $companionRoot 'artifacts\package-staging'
$output = Join-Path $companionRoot 'artifacts\ChorusGlyph.Companion.msix'
$manifest = Join-Path $PSScriptRoot 'AppxManifest.xml'
$makeAppx = 'C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\makeappx.exe'

if (-not (Test-Path $makeAppx)) { throw "makeappx.exe was not found at the expected Windows SDK path." }

Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $output -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $staging | Out-Null

dotnet publish $project -c $Configuration -r $Runtime --self-contained true -o $staging
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed." }

$assets = Join-Path $staging 'Assets'
New-Item -ItemType Directory -Force -Path $assets | Out-Null
$onePixelPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
$pngBytes = [Convert]::FromBase64String($onePixelPng)
foreach ($name in @('StoreLogo.png', 'Square150x150Logo.png', 'Square44x44Logo.png')) {
  [IO.File]::WriteAllBytes((Join-Path $assets $name), $pngBytes)
}

Copy-Item -LiteralPath $manifest -Destination (Join-Path $staging 'AppxManifest.xml')
& $makeAppx pack /d $staging /p $output /o
if ($LASTEXITCODE -ne 0) { throw "makeappx packaging failed." }

Write-Output "Created unsigned package: $output"
