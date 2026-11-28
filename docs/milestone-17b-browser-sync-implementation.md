# Milestone 17B: browser-first timed lyric synchronization

Implemented in C:/Users/Brian/Documents/GitHub/ChorusGlyph on master, on top of the existing uncommitted Milestone 16A, loading-session fix and search-tolerance work. No staging, commit, push, deployment or existing-profile extension reload was performed.

## Exact files changed for 17B (22)

- extension/src/background-core.ts
- extension/src/chorus-bridge.ts
- extension/src/media-content.ts
- extension/src/media-readers.ts
- extension/README.md
- src/domain/now-playing/now-playing-types.ts
- src/domain/now-playing/browser-extension-protocol.ts
- src/domain/now-playing/browser-extension-source.ts
- src/domain/now-playing/playback-clock.ts
- src/app/App.tsx
- src/features/synced-lyrics/SyncedLyrics.tsx
- src/features/now-playing/BrowserExtensionPanel.tsx
- src/test/browser-extension-fixtures.ts
- src/test/browser-extension-protocol.test.ts
- src/test/browser-extension-source.test.ts
- src/test/extension-background.test.ts
- src/test/extension-bridge.test.ts
- src/test/extension-media-readers.test.ts
- src/test/SyncedLyrics.test.tsx
- src/test/App.browser-playback.test.tsx
- src/test/playback-clock.test.ts
- docs/milestone-17b-browser-sync-implementation.md

The companion package, Windows source/response implementation, timing-offset persistence, manifest/host grants, dependencies, proxy, secrets and deployment settings match the pre-17B fingerprints. The background loading/navigation-generation/session-retirement fix is retained unchanged; its regression tests still pass. The shared metadata type permits optional position so the browser adapter no longer fabricates zero. Windows runtime timing behavior is unchanged and is not connected to synchronization.

## Playback transport and timing engine

The browser message protocol is version 2 throughout content scripts, background, bridge, adapter and deterministic fixtures. Song responses require an original sample envelope containing the content-script session, sample revision and observation timestamp. That envelope is forwarded unchanged when aggregation reuses cached media; workerSession/response revision/response observation time remain separate. Strict allowed fields, origin/frame/sender checks, bounds, freshness, nonce checks, revision ordering, and retired-session/generation protections remain enforced. No permissions, endpoints, broadcasts, registration or services were added.

Playback state, optional position/duration, media identity, source site and optional native rate/seeking/advancing readiness reach the frontend. Missing position is undefined, including unavailable browser adapter state, rather than zero. YouTube reads native playbackRate and seeking/readiness; existing event notifications now also observe playing/waiting/seeking/seeked/ratechange. Spotify does not invent unavailable timing information.

BrowserPlaybackClock is an injected-clock class with no fetch, storage, lyric loading or media-control behavior. It anchors to the authoritative position and original sample age; while playback is known to advance at a valid reported rate, it projects using local monotonic elapsed time. Every newer valid sample immediately replaces the anchor, including backwards seeks. Duplicate/cached revisions cannot renew the anchor age. Position projection expires after five seconds, rejects implausible future/clock discontinuities and clamps to a known duration when present. Missing duration does not disable timing. Paused media does not advance, and seeking suppresses the old line until a settled position arrives. Missing position reports Waiting for position. Unknown rate/readiness reports Timing unavailable and uses only sampled position without invented interpolation.

## Explicit binding and user behavior

Manual remains default. The concise Follow browser timing action in Active lyrics explicitly associates the existing timed document with the current browser media/candidate identity and content-script session. Following does not search or load lyrics. The binding is independent of lyric-candidate identity suppression, so position-only samples still update the clock without recreating suggestions. It is memory-only and includes metadata identity to stop on changed stream titles even when a page media ID is reused.

SyncedLyrics reuses its existing active-line calculation with mediaPosition minus the existing user timing offset. The normal UI shows only Synced, Paused, Waiting for position, Timing unavailable, Stale media data or Manual timing plus short recovery explanations. No protocol IDs, revisions, polling details or raw timestamps are rendered. Its existing manual preview pauses while following; Use manual timing restores the usual controls. Source selection returns to Manual timing, and Windows companion remains a metadata source only.

Media identity/document-session changes or a disconnect detach the binding, stop the old highlight, preserve active lyrics/readings and show that the new media has no bound document. Even when the prior song returns, follow requires another explicit association. Replacing LyricsDocument through the existing onLoaded path also detaches, including explicit LRCLIB Confirm replacement and local loads. Approved LRCLIB results still require Follow browser timing to start timing follow. No detection, seek, position update, preparation or binding action triggers an LRCLIB request. Review, search and replacement confirmation remain unchanged.

Timed documents only can enter follow mode. Untimed LRCLIB results retain Preview details and disabled Select lyrics exactly as before; the App integration test verifies plain text remains available while the previous timed document stays active. The workspace handles absent/unusable timing with an unsynchronized/manual-timing state and no fake timestamps. This milestone does not add active plain-text document loading or change the LRC model, parser, manual/local loading or provider/IndexedDB behavior.

## Validation

- Full suite: 294 tests across 39 files passed, versus the 270-test pre-17B baseline.
- New injected-clock tests cover explicit association, playing, fractional/rate-aware interpolation, sample age, immediate forward/backward reanchoring, seeking, pause/resume, cache freshness, staleness, missing position versus zero, missing duration, disconnects, song/title/session changes, document replacement, untimed documents, unknown rate/buffering, future samples, duration clamping and old revisions.
- New App.browser-playback integration tests retain the real worker, isolated bridge, frontend adapter, binding engine and lyric workspace, with only browser transport APIs/window replaced by deterministic self-written fixtures. They prove metadata reaches the engine, the active line advances, pause stops advancement, seeking removes the old line, song changes stop the previous binding, document replacement detaches, Manual works, no lyrics are automatically replaced and detection/preparation/follow send no LRCLIB request. Timed/untimed review tests preserve confirmation and preview-only boundaries.
- Protocol, source, aggregation/cache, media-reader and SyncedLyrics tests verify original sample provenance, strict schema, missing position, playback readiness and existing offset semantics. Existing companion, local/manual and LRCLIB suites pass, including the loading/session-retirement regression.
- npx tsc -b: passed.
- npm run build: passed (main JS approximately 688 kB, 266 kB gzip; existing large-chunk warning).
- node extension/build.mjs: passed; the four unpacked-extension files are rebuilt in ignored extension/dist.
- node extension/validate.mjs --built: passed; permissions/allowlists/CSP and bundled scripts validated.
- git diff --check and separate checks covering untracked 17B files: passed.

## Remaining limitations and live verification

A live browser test is required before committing/releasing. The installed extension was not reloaded and real-site playback was not used for post-change validation. Reload the unpacked extension and refresh app/media tabs together because this is protocol v2. Then explicitly follow a reviewed timed document on normal YouTube watch pages and exercise pause/resume, seeks, speed changes, buffering, SPA navigation, media closure, extension reload and Manual fallback on local and eventually deployed ChorusGlyph. Verify lyric preservation and no LRCLIB traffic during detection/timing. The Vercel site cannot exercise uncommitted frontend behavior until it is deployed; no deployment was performed.

There is nominal 2.5-second polling latency before source transitions are observed; the engine cannot detect an unheard seek before a snapshot arrives. Once seeking/new position is observed, it does not render an intermediate old anchor. Hidden-tab throttling and suspended/discarded pages may interrupt delivery; stale timing stops rather than extrapolating indefinitely. Cached metadata may remain useful for suggestions longer than the five-second synchronization window. Rendering resumes from fresh source samples, not accumulated timer ticks.

Spotify's accessible whole-second position lacks trustworthy playback-rate/buffering information in the current reader. It remains sample-based and explicitly Timing unavailable while playing, rather than presenting smooth interpolation as verified. YouTube selectors can still change. Positions describe the media timeline, not sample-accurate audio output; intros, ads, alternate recordings and large offsets can prevent correct alignment. A metadata match is not proof that an LRC belongs to the same recording. Untimed text remains preview-only as before. Windows timing still requires its separate LastUpdatedTime contract work and is intentionally not synchronized.
