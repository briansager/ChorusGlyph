# ChorusGlyph companion manual test

Start the console companion from `companion/src/ChorusGlyph.Companion`. It prints a new per-run bearer token once. Keep that token local and do not paste it into source control.

The API binds only to `http://127.0.0.1:38471`.

## Build and package

Validate the manifest:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\validate-manifest.ps1
```

Build the unsigned self-contained MSIX package:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\build-package.ps1
```

The package is written to `companion/artifacts/ChorusGlyph.Companion.msix`. The package uses identity `ChorusGlyph.Companion`, launches `ChorusGlyph.Companion.exe`, targets Windows 10 version 1809 or later, and declares `globalMediaControl`.

## Temporary development certificate

The development certificate is temporary and is not a production signing identity. The expected subject is `CN=ChorusGlyph Development`; creation defaults to a 30-day expiry and prints the exact expiry and thumbprint. Public `.cer` and private `.pfx` files are generated under `companion/artifacts/certificates/` and are ignored by Git.

Create it explicitly:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\create-dev-certificate.ps1 -ConfirmCreate
```

The script creates the certificate in the current user's personal store and exports the public certificate separately from the private PFX. Do not share or commit the PFX.

After reviewing the printed subject and expiry, import it into the current user's `TrustedPeople` store only with explicit confirmation:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\trust-dev-certificate.ps1 -ConfirmTrust
```

The script never imports into `LocalMachine\Root` and does not disable SmartScreen or certificate validation. If `CurrentUser\TrustedPeople` is insufficient for the self-signed root, the explicitly approved local-test alternative is:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\trust-dev-certificate.ps1 -StoreLocation 'Cert:\CurrentUser\Root' -ConfirmTrust
```

Remove the certificate immediately after testing. Do not use `LocalMachine\Root`.

## Install and launch

The locally generated package is unsigned. Windows normally refuses to install an unsigned MSIX. For local testing, create or obtain a development certificate whose subject matches `CN=ChorusGlyph Development`, trust it for the current user, sign the package with the Windows SDK `signtool.exe`, and then install it:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\sign-package.ps1
powershell -ExecutionPolicy Bypass -File .\packaging\install-package.ps1
```

Launch the installed package from its Start-menu entry, or use its package family name:

```powershell
$package = Get-AppxPackage -Name ChorusGlyph.Companion
Start-Process explorer.exe -ArgumentList "shell:AppsFolder\$($package.PackageFamilyName)!App"
```

The console prints a fresh bearer token once per process. Do not commit the token.

Remove the package after testing:

```powershell
Get-AppxPackage -Name ChorusGlyph.Companion | Remove-AppxPackage
```

Or use the explicit uninstall script:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\remove-package.ps1
```

After testing, remove the temporary certificate using the thumbprint printed during creation:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\remove-dev-certificate.ps1 -Thumbprint '<thumbprint>' -ConfirmRemove
```

Clean generated package and certificate files:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\clean-artifacts.ps1
```

The package can also be validated without installing it:

```powershell
makeappx unpack /p .\artifacts\ChorusGlyph.Companion.msix /d .\artifacts\unpacked
```

The companion must still be tested from the packaged launch path before claiming that GSMTC access works. An unsigned package, missing certificate trust, or unpackaged launch does not prove packaged capability behavior.

### Milestone 11C validation status

The development certificate was created with subject `CN=ChorusGlyph Development`, exported as separate `.cer` and `.pfx` files, and imported only into `Cert:\CurrentUser\TrustedPeople`. The MSIX was signed successfully with `signtool.exe`.

For the follow-up test, the same public certificate was also imported into `Cert:\CurrentUser\Root` after explicit user confirmation; `Cert:\LocalMachine\Root` was never modified. `signtool verify /pa` passed, but `Add-AppxPackage` still failed with Windows error `0x800B0109`: the root certificate of the signature was not trusted. A developer-registration fallback failed with `0x80073CFF` because the system requires a developer license or sideloading-enabled policy.

Therefore the packaged companion was not launched, GSMTC access was not tested from the packaged build, and no packaged media metadata was observed. The remaining blocker is Windows package trust/licensing on this machine, not a verified GSMTC API result.

## GSMTC packaging limitation

The proof-of-concept began as an unpackaged console application. On this machine, `GlobalSystemMediaTransportControlsSessionManager.RequestAsync()` did not provide media access there, so `/v1/health` reported `media_access_unavailable` while the process continued running.

Microsoft documents `globalMediaControl` as an app capability declared in a Windows package manifest. This milestone adds that manifest and an unsigned MSIX, but the package still requires a trusted development certificate before Windows will install it. End-to-end GSMTC access remains unverified until the signed package is installed and launched.

The local API, token protection, and no-session response remain testable without an active media session.

## Health

```powershell
curl.exe http://127.0.0.1:38471/v1/health
```

Expected shape:

```json
{"healthy":true,"status":"healthy","error":null}
```

If Windows media access is unavailable, the process should remain running and return a generic `media_access_unavailable` error.

## Unauthorized now-playing request

```powershell
curl.exe -i http://127.0.0.1:38471/v1/now-playing
```

Expected result: HTTP 401 with `{"error":"unauthorized"}`.

## Authorized now-playing request

Replace `PASTE_TOKEN_HERE` with the token printed at startup:

```powershell
curl.exe -i -H "Authorization: Bearer PASTE_TOKEN_HERE" http://127.0.0.1:38471/v1/now-playing
```

The response contains only in-memory normalized metadata. If no media session exists, `available` is `false` and `playbackState` is `none`.

## CORS preflight

Allowed origin:

```powershell
curl.exe -i -X OPTIONS `
  -H "Origin: https://chorus-glyph.vercel.app" `
  -H "Access-Control-Request-Method: GET" `
  -H "Access-Control-Request-Headers: Authorization" `
  http://127.0.0.1:38471/v1/now-playing
```

Rejected origin:

```powershell
curl.exe -i -X OPTIONS `
  -H "Origin: https://evil.example" `
  http://127.0.0.1:38471/v1/now-playing
```

The rejected request should return HTTP 403 and must not receive an allow-origin header.
