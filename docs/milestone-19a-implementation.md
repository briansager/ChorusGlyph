# Milestone 19A — Browser synchronization polish

## Repository state and retained behavior

Inspected the repository and its ancestor directories for applicable AGENTS.md instructions; none were present. Started on master at 2d5434a7e1d5eaacae9aaf4a123a1f827b2944f4 (fix: keep romanization controls visible near lyrics), tracking origin/master. The Romanize visibility fix was already committed. The tracked working tree and index were clean; companion/ was the only untracked path and was not inspected or changed.

The existing clock already handles authoritative sample timestamps, a five-second freshness limit, duplicate sample revisions, pause/resume, forward/backward seeking, supported playback rates, buffering, and document/media/session invalidation. These behaviors were retained. The clock interpolation math was not rewritten. Existing 17B records describe earlier automated validation; this milestone does not treat those records as live YouTube verification.

## Concrete gaps and changes

- Follow availability previously depended on the presence of a sample, allowing stale or unusable data and unsupported Spotify timing to appear eligible. A read-only presentation helper now checks the original sample time, position, seeking/readiness, and YouTube source. Untimed lyrics remain ineligible. The clock also rejects Spotify bindings.
- The lyrics workspace now distinguishes Manual timing, Following browser playback, Playback paused, Waiting for fresh playback data, Browser disconnected, and Timing association ended. Labels reflect the existing clock rather than treating detected metadata as synchronization.
- Explicit Follow and Use manual timing remain beside the status. Unavailable actions have brief explanations, with contextual Connect browser or Browser connection recovery. Reconnect only reconnects the existing source; the user must explicitly Follow again after an ended association.
- The clock retains the associated YouTube title and an optional association-end reason in memory. The workspace distinguishes Associated YouTube from Detected YouTube and asks users to check the lyric version before following. Metadata detection does not establish a lyric match.
- A stable polite status announces state changes; the timer remains outside the live region. Explicit Follow/manual actions transfer focus to their replacement control (or the status when Follow is disabled). Passive timing updates do not move focus.
- Detailed clock/connection notices remain in the existing Reading and timing help disclosure. Compact wrapping controls preserve the lyrics-first layout, Romanize, and language selection.

No extension transport/behavior, provider algorithm, cache, dependency, permissions, proxy/deployment configuration, Windows timing, or companion files changed. Layout/status changes do not search, load lyrics, rerun providers, or rebind media. Raw readings, readable formatting, local corrections, lyric timestamps, and offsets retain their existing data paths.

## Changed files

Production: src/app/App.tsx; src/domain/now-playing/playback-clock.ts; src/features/now-playing/BrowserExtensionPanel.tsx (support wording only); src/features/synced-lyrics/SyncedLyrics.tsx; new src/features/synced-lyrics/browser-timing-presentation.ts; src/styles/index.css.

Regression coverage: src/test/App.browser-playback.test.tsx; src/test/SyncedLyrics.test.tsx; src/test/playback-clock.test.ts; new src/test/browser-timing-presentation.test.ts. This record is the only documentation change.

Tests cover availability and malformed/stale/future samples, paused samples, unsupported Spotify, status mapping, associated-title lifecycle, song/document/disconnection invalidation, reconnect without rebinding, repeated cached samples, rate changes and buffering, recovery actions, keyboard focus, stable live status, retained corrections/offsets, and no fetch/provider rerun during recovery. Existing tests continue covering pause/resume, seeking, document replacement, settings, and Readable/Raw association preservation.

## Validation actually performed

- npm test: 344 tests passed across 43 files (including 16 added cases).
- .\node_modules\.bin\tsc.cmd -b: passed using the installed compiler.
- npm run build: passed (TypeScript and Vite production bundle).
- node extension/build.mjs: passed, building and validating four generated extension files.
- node extension/validate.mjs: passed manifest/allowlist validation.
- node extension/validate.mjs --built: passed manifest/allowlist and built-script validation.
- git diff --check: passed; new files separately checked for trailing whitespace and final newlines.

Browser checks used the local Vite app and an isolated temporary fixture rendering the actual SyncedLyrics and BrowserPlaybackClock. The fixture was removed after testing. Actual app layouts were inspected at 1440×900, 1366×768, and 390×844: Romanize/timing controls and the first lyric rows remain in the initial viewport; no horizontal overflow was observed. Keyboard activation of Browser connection opened and focused the existing connection disclosure. Simulation verified explicit Follow, associated title, paused and seeking states, five-second expiry, disconnection, reconnect without rebinding, song-change invalidation, and Readable/Raw/settings preserving association and a local correction. A visible focus outline was observed on Use manual timing after keyboard Follow. Screenshots were saved outside the repository under the task outputs/milestone-19a folder.

These are simulated browser checks, not actual live YouTube playback. Screen-reader speech was not tested. Existing polling/freshness thresholds and background-tab throttling remain; supported extension permissions and a working YouTube watch page still require manual end-to-end checking. Multi-tab selection remains for 19B. Spotify timing remains unsupported. No commit or push was performed.
