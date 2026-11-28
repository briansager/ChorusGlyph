# Milestone 17A: playback synchronization feasibility

Audit date: 27 November 2026 (Asia/Manila). Repository: C:/Users/Brian/Documents/GitHub/ChorusGlyph. This is a feasibility report, not a synchronization implementation. Existing uncommitted Milestone 16A/search-tolerance work is the baseline.

## Verdict and source capability table

**Overall: feasible after a small browser/frontend playback-contract change; no automatic external-audio synchronization exists today.** The browser has real positions already; the missing pieces are timing provenance, a lossless frontend snapshot, explicit binding of the active lyric document to the selected media instance, and a clock controller. It is not generally blocked by missing playback position. Individual media records without position are blocked and must use Manual.

Windows exposes position fields, but reliable interpolation is not established by the current companion contract: position is publisher-dependent, cached, and lacks the timeline timestamp/rate needed to age it accurately. Do not promise Windows synchronization in a frontend-only milestone. Manual preview is feasible now as a user-driven clock, not automatic audio synchronization.

| Capability | Browser extension | Windows companion | Manual mode |
| --- | --- | --- | --- |
| Playback state | playing/paused from supported UI/native video | playing/paused/stopped/none/unknown in raw API; frontend collapses all except playing to paused | Local playing/paused |
| Position | Optional seconds: native YouTube currentTime; parsed whole-second Spotify player text | Optional positionSeconds from Windows timeline.Position.TotalSeconds | Local elapsed seconds, starting at zero; programmatic seek exists |
| Duration | Optional seconds; invalid/live duration omitted | Optional durationSeconds from timeline.EndTime, not EndTime minus StartTime | Optional constructor field; default workspace timer does not receive document duration |
| Song identity | sourceSite + mediaIdentity; content-script session distinguishes documents but is dropped by worker response | sessionId is application ID, not track ID; metadata + identity revision distinguish songs imperfectly | No external song identity; generic timer metadata |
| Revision | Content-script counter increments per sample; worker response counter increments per reply; sample counter is not forwarded | Revision changes only with metadata/session identity, not position or pause/play | None |
| Observation timestamp | Packet observedAt is sample-time Date.now(); response observedAt is newly stamped by worker, not original sample time | observedAtUtc is monitor normalization time, not Windows timeline.LastUpdatedTime | No public timestamp; timer uses local performance.now() internally |
| Frontend timing provenance | Generic getState/status drops worker/sample timestamps and counters; missing position becomes zero | Generic getState drops timestamp/session/revision; missing position becomes zero; status retains raw media | Local timer owns its clock |
| Nominal update cadence | Connected frontend polls every 2.5s; content events debounce 250ms; worker samples have 1s timeout | Frontend polls 2.5s after previous health + media requests finish, with shared 4s timeout; monitor refresh is event-driven with 150ms debounce | Read on demand; animation frames while preview runs; subscriptions notify on controls, not every frame |
| Honest feasibility | Small contract/controller change; missing position disables follow mode; Spotify precision limited | Position exists, but trustworthy automatic follow needs a separately approved timing contract/package audit | Existing preview works; following audio without a source is blocked by missing external position |

## Code evidence and current data flow

References below are repository-relative source locations, with one-based line numbers.

- src/domain/now-playing/now-playing-source.ts:3 defines only getState/subscribe. now-playing-types.ts:3 requires position but contains no validity, availability, identity, revision, timestamp or rate. Therefore the common abstraction cannot safely distinguish a missing sample from position zero.
- src/domain/now-playing/browser-extension-protocol.ts:12 defines optional position/duration and media identity. MediaPacket at line 24 has session/revision/observedAt. BridgeResponse at line 40 has a worker session/response revision/time but no selected media-sample provenance. Freshness at line 63 permits metadata up to 15s old and 5s into the future; that is not a synchronization accuracy guarantee.
- extension/src/media-readers.ts:25 reads YouTube currentTime/duration, line 28 uses paused; lines 47-52 parse Spotify position/duration and English Play/Pause controls. Unknown Spotify controls return no-media, not invented timing. Missing artist/duration need not prevent usable position.
- extension/src/media-content.ts:5 creates a document session; lines 7-9 stamp/increment samples. The script responds to sample requests and observes play/pause/loadedmetadata/emptied/yt-navigate-finish/popstate plus pagehide, with 250ms debounce. It does not currently observe seeked, seeking, waiting, playing or ratechange and does not expose playbackRate or buffering/seeking state.
- extension/src/background-core.ts:27 validates samples; lines 32-34 enforce retired-session/high-water rules. Lines 41-42 generate a NEW response timestamp, and line 65 returns media without original packet session/revision/time. If a fresh sample request fails, a cached entry up to 15s old may be returned with a new response timestamp/revision. A frontend cannot detect the real position age from that response. Navigation generation and the corrected loading/session-retirement behavior at lines 82-89 must remain intact.
- BrowserExtensionSource at src/domain/now-playing/browser-extension-source.ts:26 coerces missing position to zero. Lines 50-53 attach the listener before the first request and poll every 2.5s; lines 81-90 validate source/origin/nonce/freshness/worker revision, then publish media while discarding timing provenance. Timeouts are 1.8s. There is no worker broadcast or tab-registration dependency.
- src/domain/now-playing/windows-companion-types.ts:18 contains all six requested raw field categories. windows-companion-source.ts:12-13 specifies 2.5s polling/4s timeout; line 136 suppresses scheduling while hidden, and line 122 schedules on return to visibility. Lines 149-176 perform sequential health/media reads. Validation at lines 48-51 does not validate finite position/duration or parse/check observedAtUtc age. Lines 171-176 collapse state and substitute zero; disconnect/error status does not necessarily clear the last getState media. Consumers must check availability/status instead of reusing cached getState indefinitely.
- companion/src/ChorusGlyph.Companion/Media/WindowsMediaSessionReader.cs:43-55 reads media/playback/timeline values; sessionId is SourceAppUserModelId. It ignores timeline.LastUpdatedTime, StartTime and playback rate. MediaSessionMonitor.cs:17,37-40,58-63 refreshes on startup/events with 150ms debounce, not a periodic position loop. Program.cs:47-54 serves monitor.Current without reading a new position. MediaSnapshotNormalizer.cs:10-17 increments revision only when identity metadata changes and line 31 stamps normalization time. Position-only changes deliberately keep the revision. Do not reuse the browser rule that every position sample needs a strictly greater identity revision for Windows.
- src/domain/lyrics/lyric-types.ts:8 and lyrics-types.ts:3 contain timed lines and optional duration. lrc-parser.ts:8 converts minute/second/fraction values to seconds, sorts at line 54, and uses the next start as endTime at line 58. It does not apply LRC offset headers, parse word timing, or synthesize timestamps for plain text.
- src/features/synced-lyrics/SyncedLyrics.tsx:27 already selects the line whose start <= currentTime - offset < end. Before the first start there is no active line; the last line has no end unless supplied. Equal timestamps currently give earlier duplicates zero-length intervals. Lines 57-85 construct one ManualTimer and update via animation frames. The component accepts ManualTimer-specific controls, not a generic external clock. App.tsx:299 passes lyrics/readings/offset but no playback source or external time. Source updates currently feed candidates only (App.tsx:62-95); identity suppression intentionally ignores position changes for suggestions. Do not route timing through that reducer.
- ManualTimer (src/domain/now-playing/manual-timer.ts:21,48,59,77) uses performance.now(), supports pause/reset/seek and has a pull-based current-time API. It is retained for the component lifetime; loading a new LyricsDocument does not currently reset its ref. Future synchronization binding must explicitly reset/detach on document changes rather than letting the prior timer drive a newly loaded document.

## Clock interpretation, offset and lyric compatibility

LRC values and media positions are both expressed in seconds along a media timeline. They are not readings of the same clock. LRC describes a recording-relative offset; YouTube reports its video timeline; Spotify exposes a rounded player position; Windows exposes a publisher timeline. Date.now()/observedAtUtc are wall-clock observations, while performance.now() is a local monotonic elapsed-time clock. Do not compare performance.now() values across independent tabs or subtract an LRC startTime from an epoch timestamp.

Synchronization assumes the audio and LRC describe the same recording and time origin. Video intros, edits, live versions, ads, nonzero media start times and alternate recordings can violate that assumption even if titles match. The current Windows duration calculation also assumes a zero start. Metadata matching cannot prove recording equivalence. HTML currentTime is an approximate playback position, not sample-accurate audio output timing ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime)).

The existing offset can be reused exactly: lyricTime = estimatedMediaPosition - timingOffset. Positive delays lyrics and negative advances them. src/domain/now-playing/timing-offset.ts:1-4,13-28 persists one global value from -5s to +5s in 0.05s steps. Keep those controls/semantics; do not use them to disguise polling drift or assume one setting corrects every recording/source. Large intros or time-stretched recordings may exceed a constant offset. No per-source setting is required for the smallest boundary.

Timed LRCLIB results convert locally through createLrclibDocument (src/domain/lyrics/lrclib-source.ts:36-55), so a separate playback controller need not change lyric fetching or onLoaded. Untimed records retain plainLyrics in the review and Preview details (LrclibResultReview.tsx:23-28), but selection is disabled when no timed document exists. **The current LyricsDocument model cannot represent an active untimed document**: every line requires startTime, and paste/file sources reject text without valid LRC. Preserve existing unsynchronized previews and never make up timestamps. If future requirements mean loading plain text into the active workspace, that needs a separate timed/untimed document union and renderer/conversion work; it is not a small clock change and is outside the recommended 17B scope.

## Can lifecycle transitions be handled?

The current lyric preview does not follow any external transition. After the recommended boundary:

| Transition | Required handling and current limitation |
| --- | --- |
| Play/resume | Anchor to a fresh sample, then interpolate only when rate and advancing state are known. Current playing flag alone cannot distinguish buffering. |
| Pause | Stop interpolation at the fresh reported position. Existing polling may delay detection by a poll interval or more. |
| Seek | Snap forward or backward to the next authoritative position; do not smooth a seek or assume position is monotonic. Seek events improve latency, not a new service. |
| Navigation | Invalidate old generations/anchors, retain the corrected session-retirement behavior, await fresh identity; a new media/document binding requires deliberate approval. |
| Song change | Detach follow mode immediately upon observing changed media identity; preserve active lyrics and candidate/search/review state. Do not auto-search/load/bind the new song. |
| Tab selection/closure | Worker selection can switch among tabs. A content-script instance identity, not song title alone, must pin the lyric binding. Closure/no-media detaches. Detection remains delayed until next poll. |
| Extension disconnect/reload | Clear external timing validity on timeout/invalidated context; stop extrapolating. Do not reset lyric content or silently start Manual. Refresh/reconnect behavior remains as documented. |
| Companion disconnect/error | Use connection status to invalidate timing, despite old getState data; never keep extrapolating stale position. No companion package change is authorized here. |
| Missing duration | Allow finite position and line selection; omit progress/end clamping. Missing duration is not missing position. |
| Missing position | Mark unavailable, never substitute 0 for synchronization; keep text and offer Manual. |
| Untimed lyrics | Show unsynchronized text/preview; no active-line synchronization, duration-based guessed timing or automatic loading. |

## Drift risks and recommended algorithm

Use **source snapshots plus bounded local interpolation**. Direct-only snapshots make line changes stair-step with approximately 2.5s nominal latency, plus sampling/transport delays; Spotify text introduces roughly one-second quantization. Local elapsed time alone cannot observe seeks, pauses, buffering, rate changes or source switches. A higher reply revision does not mean a newly sampled position, especially with worker caching. Windows identity revision is not a per-position sequence.

Algorithm proposed for 17B (not implemented):

1. Manual remains default. Explicitly follow timing for the already-loaded timed document and bind it in memory to the selected media instance/identity. Do not infer that detection or LRCLIB confirmation alone authorizes changing the clock.
2. Accept only finite nonnegative source position, allowed origin/site, matching bound identity/session, valid availability, original sample time, and correct per-source ordering. Preserve all existing nonce, generation, stale-response and source checks. Response-time freshness must never launder a cached sample.
3. At receipt record local monotonic time r and bounded sample age a. A starting policy is a maximum 5s sample/extrapolation age, tighter than the existing 15s metadata window; reject implausible future ages/clock jumps. Measure transport latency but do not blindly add half an RTT for arbitrarily old cached data. These numerical thresholds require testing, not an accuracy promise.
4. For a fresh sample known to be advancing at rate v, project P(now) = samplePosition + v * (a + (performance.now() - r)/1000). A paused/seeking/buffering sample does not advance. Clamp to zero and to trustworthy duration when present. Unknown rate/advancing state means direct snapshots only, with reduced-accuracy status, not assumed perfect 1x interpolation.
5. On a seek, resume, identity/session transition or large error, hard re-anchor. For small same-session jitter (initial tuning: <=0.25s), optionally slew toward the authoritative anchor within the freshness budget. Never suppress legitimate backwards seeks. Reconcile on every fresh snapshot; an unchanged original sample revision/time must not restart the age budget.
6. Request animation frames only to render an estimate. On visibility return, suspension, timeout or long scheduling gap, suspend follow mode until a fresh sample arrives. Recompute from the anchor, never sum expected timer ticks. On invalid binding/stale timing, stop the external highlight and leave the lyrics/readings/offset in place; Manual requires its normal explicit start.
7. Use the existing active-line rule against P(now) - offset. Reset clock binding when onLoaded replaces the document. Do not change LRCLIB requests, review confirmation or candidate identity rules.

Browser timer scheduling is not a fixed service-level interval: background tabs can be throttled and animation frames can pause. Chrome documents hidden-page timer throttling ([Chrome documentation](https://developer.chrome.com/blog/timer-throttling-in-chrome-88)). performance.now() is monotonic, unlike the adjustable wall clock ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now)); use wall-clock timestamps to estimate bounded initial age and monotonic elapsed time thereafter. Playback-rate changes and buffering need explicit inputs, not just faster polling. Supported UI selectors, browser suspension and publisher behavior remain practical limits.

## Smallest future 17B implementation boundary and exact file plan

Recommend browser timing follow plus unchanged Manual fallback first; retain Windows metadata integration and explicitly keep reliable Windows timing follow unavailable until its timing provenance is addressed. No native companion, manifest permissions, deployment, proxy, new endpoints/services or dependencies are required for this browser-first boundary. This is a proposed future edit list, not changes made in 17A.

Production files to modify:

- src/domain/now-playing/now-playing-types.ts: add a discriminated playback snapshot with optional/invalid position, availability, media identity/instance, original observation time, sample revision, optional rate/seeking/advancing state. Keep legacy metadata consumers compatible.
- src/domain/now-playing/now-playing-source.ts: add a timing-specific snapshot/subscription interface alongside existing metadata getState/subscribe; do not force existing missing-value adapters to invent position.
- src/domain/now-playing/browser-extension-protocol.ts: forward original media session, media revision and sample timestamp separately from worker response revision/time; add optional validated rate/seeking/advancing fields and update strict allowed keys. Coordinate/bump protocol version for this development extension rather than accepting unknown fields silently.
- extension/src/media-readers.ts: expose YouTube playbackRate and conservative seeking/advancing readiness; retain honest missing/rounded Spotify timing. Do not invent Spotify rate or buffering state.
- extension/src/media-content.ts: observe seek/rate/waiting/playing transitions for the existing sample path. Keep bounded metadata-only messages and current origin rules.
- extension/src/background-core.ts: propagate selected entry's original session/revision/time. Keep the session-retirement fix and navigation-generation logic unchanged; no broadcast or registration system is needed.
- extension/src/chorus-bridge.ts: validate/forward the expanded allowlisted timing fields. No new page commands or origin access.
- src/domain/now-playing/browser-extension-source.ts: expose lossless timing snapshots and explicit invalidation/monotonic receipt time; preserve metadata-source behavior and no-network detection.
- src/app/App.tsx: own the opt-in document/media binding and timing controller independently of candidate state; pass read-only external time to SyncedLyrics; detach on document/source/identity invalidation.
- src/features/now-playing/BrowserExtensionPanel.tsx: minimal explicit follow/stop action and availability wording within the existing panel, subject to 17B UI approval; no workspace rearrangement.
- src/features/synced-lyrics/SyncedLyrics.tsx: accept optional external clock view while retaining ManualTimer controls/default; reuse active-line and offset logic without mutating document lines.

New production file:

- src/domain/now-playing/playback-clock.ts: pure anchor/interpolation/freshness/binding controller with injected monotonic clock. No fetch, lyric-loading or persistence responsibilities.

Planned test files:

- src/test/playback-clock.test.ts (new)
- src/test/browser-extension-protocol.test.ts
- src/test/browser-extension-source.test.ts
- src/test/extension-media-readers.test.ts
- src/test/extension-background.test.ts
- src/test/extension-bridge.test.ts
- src/test/App.browser-extension.test.tsx
- src/test/SyncedLyrics.test.tsx
- src/test/App.test.tsx

Existing ManualTimer, timing-offset, parser and lyric-loading implementations need no production edits for that minimum boundary. Existing manual, Windows, LRCLIB and local-file suites must continue passing. docs/milestone-17a-playback-sync-feasibility.md and extension/README.md would need their status/behavior updated when 17B is actually implemented.

Windows timing is a separate approval boundary. A future frontend adapter must preserve missing position, parse/validate observedAtUtc and status, permit equal identity revision for newer timeline observations, and detect reconnect/restart. Changes would be in src/domain/now-playing/windows-companion-source.ts and windows-companion-types.ts plus their tests. The package would also need true timeline position provenance/rate and start/end semantics, affecting companion/src/ChorusGlyph.Companion/Media/WindowsMediaSessionReader.cs, MediaContracts.cs, MediaSnapshotNormalizer.cs and Api/Contracts/ApiContracts.cs, with tests. If refreshing per request is chosen, Program.cs/MediaSessionMonitor.cs also need review. None are authorized or modified by this audit or included in the minimum browser-first 17B plan.

Microsoft specifies that timeline Position is current as of LastUpdatedTime, whose value is UTC. The current reader omits that field; its observedAtUtc cannot substitute for it ([Position](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessiontimelineproperties.position?view=winrt-26100), [LastUpdatedTime](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessiontimelineproperties.lastupdatedtime?view=winrt-28000)). Polling the unchanged cached endpoint faster cannot solve that missing provenance. Applications that do not publish usable timelines must remain metadata-only even after a future companion enhancement.

## Required 17B tests and acceptance limits

- Injected-clock play/pause/resume; fractional position; forward/backward seek; known variable rate; rate missing; buffering; no timer-tick accumulation or indefinite extrapolation.
- Original sample age survives cached worker replies; duplicate/replayed samples do not refresh the anchor; bounded future timestamps; Date.now clock changes; worker restart; late replies and out-of-order sequences.
- Loading/SPA navigation with the same live session still works; confirmed replacement retires the old session; old in-flight generation responses and closed-tab samples never reactivate timing.
- Two tabs playing the same song at different positions, active-tab changes, song changes and repeated tracks cannot rebind the active document silently.
- Missing/NaN/infinite/negative position never becomes a valid zero; missing duration still allows timing; known end-of-track stops correctly; nonzero origins/live media stay unsupported unless explicitly mapped.
- Positive/negative/global offset semantics, before-first-line and after-last-line behavior, duplicate LRC timestamps, empty document and document replacement while following.
- Untimed record previews remain available, never receive invented timestamps and cannot enter follow mode; malformed timing remains unselectable as today.
- Disconnect/no-media/unsupported/timeout/browser throttling/suspension freezes external timing, preserves content/readings and offers Manual; visibility return requires a fresh anchor.
- Detection and every position update make zero LRCLIB requests; Prepare remains local; search/review/Confirm replacement, paste/file loading, provider comparison and IndexedDB behavior are unchanged.
- Native live checks remain necessary for YouTube pause/seek/buffering/rate/navigation, Spotify accessible UI timing, background-tab throttling, and eventual Windows publisher-specific timeline behavior. No sample-accurate or arbitrary-desktop-app support claim follows from unit tests.

## Audit validation and changes

Only this documentation file was added for 17A. No source/test files, UI layout, companion package, session-retirement fix, secrets, permissions, dependencies, proxy or deployment settings were modified. No new tests were necessary to assert unimplemented synchronization behavior.

Existing targeted tests were run to verify the audited clock, parser, source contracts, lifecycle, review and lyric-preservation behavior: 74 tests passed across 12 files. The exact suite list was manual-timer, SyncedLyrics, lrc-parser, lrclib-source, windows-companion-source, browser-extension-source, browser-extension-protocol, extension-background, extension-media-readers, lrclib-result-review, App.browser-extension and App. A production rebuild/full-suite rerun was unnecessary for documentation-only work; the prior implementation validation was 270 tests across 37 files and a passing TypeScript/production build, not a new 17A run. Repository content fingerprints excluding this new report were compared before/after, and whitespace was checked. No commit or push.
