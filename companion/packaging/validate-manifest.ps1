param(
  [string]$ManifestPath = "$PSScriptRoot\AppxManifest.xml"
)

$ErrorActionPreference = 'Stop'
[xml]$manifest = Get-Content -LiteralPath $ManifestPath
$ns = New-Object System.Xml.XmlNamespaceManager($manifest.NameTable)
$ns.AddNamespace('f', 'http://schemas.microsoft.com/appx/manifest/foundation/windows10')
$ns.AddNamespace('uap7', 'http://schemas.microsoft.com/appx/manifest/uap/windows10/7')
$identity = $manifest.Package.Identity
$application = $manifest.Package.Applications.Application
$capability = $manifest.SelectSingleNode('/f:Package/f:Capabilities/uap7:Capability', $ns)
$target = $manifest.Package.Dependencies.TargetDeviceFamily

if ($identity.Name -ne 'ChorusGlyph.Companion') { throw 'Unexpected package identity.' }
if ($identity.ProcessorArchitecture -ne 'x64') { throw 'Unexpected package architecture.' }
if ($application.Executable -ne 'ChorusGlyph.Companion.exe') { throw 'Unexpected executable entry point.' }
if ($application.EntryPoint -ne 'Windows.FullTrustApplication') { throw 'Unexpected application entry point.' }
if ($capability.Name -ne 'globalMediaControl') { throw 'globalMediaControl capability is missing.' }
if ([version]$target.MinVersion -lt [version]'10.0.17763.0') { throw 'Package minimum Windows version is too low.' }

Write-Output 'Package manifest identity, executable, capability, and minimum version are valid.'
