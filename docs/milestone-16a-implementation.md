# Milestone 16A implementation report

Implemented an optional browser-extension now-playing prototype in the GitHub checkout, based on master at ca97cb072872338a5c2370bc7fd3b77cf5c8b425. No commit, staging, push, deployment change, or publication was performed.

## Scope: 29 intended files

Modified:

- src/app/App.tsx
- src/features/now-playing/WindowsCompanionPanel.tsx
- src/features/lyric-suggestions/LyricSuggestions.tsx

Added:

- extension/manifest.json
- extension/build.mjs
- extension/validate.mjs
- extension/README.md
- extension/src/chrome-api.ts
- extension/src/background.ts
- extension/src/background-core.ts
- extension/src/media-readers.ts
- extension/src/media-content.ts
- extension/src/chorus-bridge.ts
- extension/src/chorus-content.ts
- src/domain/now-playing/browser-extension-protocol.ts
- src/domain/now-playing/browser-extension-source.ts
- src/domain/lyrics-candidates/browser-extension-candidate.ts
- src/features/now-playing/BrowserExtensionPanel.tsx
- src/test/browser-extension-fixtures.ts
- src/test/browser-extension-protocol.test.ts
- src/test/browser-extension-source.test.ts
- src/test/browser-extension-candidate.test.ts
- src/test/BrowserExtensionPanel.test.tsx
- src/test/App.browser-extension.test.tsx
- src/test/extension-media-readers.test.ts
- src/test/extension-background.test.ts
- src/test/extension-bridge.test.ts
- src/test/extension-build.test.ts
- docs/milestone-16a-implementation.md

Generated extension/dist and frontend dist outputs remain ignored. Existing untracked companion/ is unrelated and untouched.

## Inspection and integration decisions

Inspected NowPlayingSource, WindowsCompanionSource, the candidate model/normalizer/reducer, App metadata source selection, lyric suggestions, LyricsDocument, and the existing LRCLIB review/loading path before editing. BrowserExtensionSource implements the existing source interface with an additional subscription for its five installation/media states. The shared metadata panel receives optional extension controls; its existing Windows handlers and domain/protocol files remain unchanged.

The frontend can receive advisory metadata without adding network endpoints, relaxing CSP, granting cross-origin fetch access, or exposing lyric-loading actions. An isolated content bridge validates exact app origins, same window, schema, version and nonce; the worker validates own-extension/top-frame senders and media origins. Session/revision/freshness and tab-generation checks reject stale observations. Same-origin page JavaScript can still forge window messages: this is an advisory transport, not an authentication boundary. Metadata never triggers a provider call or lyric replacement.

Manual remains the default. Selecting Browser extension performs a presence probe; Connect explicitly starts fresh sampling. The source never contacts the Windows localhost endpoint. Five clear states cover not installed, installed/disconnected, no media, song detected, and unsupported page. Disabled/blocked access is explained as another possible reason for no response.

A detected song becomes the existing non-destructive candidate. Original display text is preserved; existing conservative normalization determines identity using site, media ID, title, artist, and album. Position, playback state and transport revision do not recreate a candidate. No lyric match confidence is invented. The existing explicit Prepare lyric search -> Search LRCLIB -> review -> Select lyrics -> confirmation -> onLoaded sequence is preserved. Active lyrics, manual timing, local LRC, existing suggestions/review, provider comparison and IndexedDB behavior remain on their existing paths.

## Extension boundaries and limitations

Manifest V3 has a background service worker, supported-media content script, and ChorusGlyph content bridge. Hosts are only www.youtube.com, open.spotify.com, the production chorus-glyph.vercel.app origin, and exact local ports 5173/4173 for localhost/127.0.0.1. No all_urls, API permissions, credentials, external service, telemetry, storage, cookies, audio, lyrics, or page contents are transmitted. The extension/source stores metadata only in memory. Extension bundles have no fetch path and extension-page CSP forbids network connections.

YouTube ordinary watch pages require matching page/video identity, loaded native video, title UI and no detected ad. Channel is optional and explicitly distinguished from a performing artist. Spotify Web requires recognized accessible player UI, track identity and English Play/Pause labels; absent/unrecognized metadata reports no media rather than guessing. Optional fields remain absent. There are no hidden framework-state or private API workarounds. Selectors, multi-tab prioritization, installation, lifecycle recovery and manual checks are documented in extension/README.md.

This is browser media only. It does not support desktop Spotify, VLC, games, arbitrary Windows apps, YouTube Shorts/embeds, Spotify embeds, arbitrary Vercel previews, unknown Spotify UI/localizations, or a track picker across tabs. The current lyric preview clock remains manual. Reloading the extension requires refreshing already-open app/media tabs. Live authenticated Spotify and real YouTube UI compatibility remain manual validation tasks; deterministic fixtures do not prove current site DOM compatibility.

## Validation

- Full suite: 227 tests across 36 files passed (includes all 188 existing tests).
- Fixtures cover YouTube playing/paused, Spotify playing, no media, missing artist, unsupported page, song change, position-only updates, unavailable extension, and stale metadata; all data is self-written.
- Additional tests cover strict origin/schema boundaries, replay protection, worker restart and navigation/tab removal, malicious/invalid bridge packets, candidate stability, no detection/preparation network request, explicit search/review/confirmation, active-lyric preservation and existing Manual/Windows controls.
- npm run build: TypeScript and production Vite build passed; no dependency/configuration changes. Main JS output is approximately 681 kB (263 kB gzip).
- node extension/build.mjs: passed; four unpacked-extension output files built using existing Vite tooling.
- node extension/validate.mjs --built: passed; exact allowlists and manifest policy checked, generated scripts parsed, forbidden dynamic execution/network/storage patterns checked.
- Native Edge smoke in an isolated temporary profile: unpacked service worker loaded. Production frontend -> isolated bridge -> worker -> synthetic Spotify UI -> candidate passed. Installed/disconnected and no-media states, explicit preparation, preservation of manually loaded lyrics, and tab-closure clearing passed. These are fixture-backed browser checks, not live Spotify account validation.
- Chrome branded headless loading through command-line flags did not produce a service worker in the initial smoke attempt. No Chrome native-install success is claimed; Chrome Developer mode installation remains a manual follow-up. Edge loaded the identical MV3 bundle successfully. No existing browser profile was modified.
- git diff --check: passed. Added-file whitespace and exact intended-file scope checked separately because untracked files are not covered by git diff.
- SHA-256 inventories match the pre-implementation baseline for companion/, proxy/, .github/, .git/, .env.local, vite.config.ts, package.json and package-lock.json. No Windows companion domain files or existing tests changed. GitHub Pages remains untouched.

## Loading-session regression fix

Live diagnostics confirmed a valid YouTube sample was rejected in background accept(): retiredSession=true, sameSession=true, newerRevision=true, sampleRevision=161 and previousRevision=154. The page identity, title/channel selectors, loaded/playing video, content-script context and direct worker sample all passed. The worker's loading handler had retired the still-live session before its next snapshot could be aggregated.

The fix changes only background-core.ts, extension-background.test.ts and this report relative to the previously validated Milestone 16A implementation. Loading/URL events still increment the navigation generation and remove the displayed cache entry. They no longer retire a session. Accepting a valid replacement content-script session retires its predecessor through the existing accept() path. Existing allowed-origin, sender, source-site, schema, freshness, high-water revision and retired-session validation is unchanged. There are no new permissions, endpoints, broadcasts, registration messages or services.

The new integration regression establishes a session through the real background/bridge/frontend-source implementations with mocked browser transport, emits a tab loading event, and verifies a higher revision from the same session reaches frontend subscribers on the next scheduled snapshot without fetch calls. A second regression verifies loading invalidates an in-flight response while later recovery retains revision protection. The replacement-session test now verifies that a newly accepted session retires the old session and rejects even its higher revisions. These three affected cases failed before the fix; all 227 tests pass after it, including existing YouTube readers, active-lyric preservation, explicit LRCLIB search/review/confirmation, Manual and Windows companion coverage.

Extension build, TypeScript/production build, manifest/built-script validation, git diff --check and intended-file whitespace checks passed again. The fixed unpacked bundle is rebuilt in extension/dist. It has not been reloaded into the user's installed extension or verified against live playback after this fix; reload the installed extension and refresh both app/media tabs for the remaining live check. Existing Spotify UI/localization and supported-origin limitations still apply. No staging, commit or push was performed.
