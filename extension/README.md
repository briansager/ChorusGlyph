# Browser now-playing extension — current policy through Milestone 19B

This optional Manifest V3 extension supports YouTube watch pages. Spotify is unavailable; the existing host allowlist is unchanged. It does not support Spotify desktop, VLC, games, or arbitrary Windows applications. Manual input remains the default. The Windows companion remains a separate, unchanged integration.

## Build and install

From the repository root, with the existing npm dependencies installed:

```sh
node extension/build.mjs
node extension/validate.mjs --built
```

Open `chrome://extensions` or `edge://extensions`, enable Developer mode, choose **Load unpacked**, and select the absolute `extension/dist` directory in this checkout. This builds four files: manifest.json, background.js, media-content.js, and chorus-content.js. Generated files are ignored; there is no store package or publishing step.

Refresh both ChorusGlyph and supported media tabs after installing or reloading the extension. Open ChorusGlyph, select **Browser extension**, then **Connect extension**. Selecting the source probes installation; Connect starts metadata polling. Disconnect or return to Manual to stop frontend polling. No localhost companion request is made.

Supported frontend origins are exactly https://chorus-glyph.vercel.app, http://localhost:5173, http://127.0.0.1:5173, http://localhost:4173, and http://127.0.0.1:4173. Other Vercel preview URLs and development ports are intentionally unavailable. Adding an origin requires an explicit source/manifest/validator change, rebuilding, and reviewing its permission grant; do not broaden to all URLs.

## Metadata and explicit lyric actions

Existing media host grants remain exactly https://www.youtube.com and https://open.spotify.com, but 19B content/worker/adapter paths accept YouTube only. No verified Spotify current-track identity has been established. Metadata contains title, optional artist/album, playing/paused state, optional position/duration, source site, media identity, session, revision, and observation timestamp. Full URLs, query strings, lyrics, audio, page HTML, cookies, tokens, and credentials are never sent in extension messages.

Detection creates an advisory song candidate. Position and pause/play changes do not replace a candidate or its edits. Select/edit a suggestion and choose **Prepare lyric search**, then explicitly **Search LRCLIB**. Review a lyric result, **Select lyrics**, and confirm replacement through the existing loading workflow. Detection and preparation do not make LRCLIB requests. Active lyric content remains unchanged until the existing explicit lyric-loading action. Browser timing follow is a separate explicit association in the active lyric workspace. Candidate data is not persisted by this extension or source; existing explicitly approved application persistence is unchanged.

## Documented DOM contracts and limitations

These selectors are site-owned UI contracts, not public APIs; either site can change them. Tests use self-written deterministic fixtures, not scraped or recorded account data. Live authenticated Spotify UI and real YouTube playback must still be checked manually before claiming broad compatibility.

- YouTube supports ordinary `/watch?v=` pages with an 11-character video identity. `ytd-watch-flexy[video-id]` must agree with the URL. The title is `ytd-watch-metadata h1 yt-formatted-string`; optional channel is `ytd-watch-metadata #owner ytd-channel-name a`. Playback comes from `#movie_player video.html5-main-video` with loaded metadata. Ads identified by `#movie_player.ad-showing` and ended/unready media are unavailable. Shorts, embeds, home pages, and other layouts are unsupported. A channel is labeled as a channel and may not be the performing artist. Titles are never split to invent an artist. Nonfinite/live duration is omitted.
- Spotify Web is unavailable. Its legacy pure DOM reader remains covered by fixtures, but the extension content/worker and frontend adapter do not advertise or follow Spotify. No private API or identity workaround was added.
- Missing artist/album/timing stays missing. Unrecognized UI reports **No supported media detected**; unrelated pages report **Unsupported page** when determinable. Without broad tab access, an unrelated active tab's URL can be hidden by the browser, so the generic unsupported state does not identify the page.
- Multiple YouTube tabs: before selecting a source, use the single playing source; if none are playing, use a single paused source. Multiple eligible sources show **Connected · Choose a YouTube tab** with no media/timing payload. Play only the intended tab, or close extras. Active-tab, recent-play and tab-ID tie breakers were removed. Once detected, an opaque media-instance pin keeps that source selected even when paused or another tab gains focus/plays. Disconnect/reconnect deliberately releases selection; it never follows lyrics automatically. An ended source can be replaced by new detected metadata, but lyrics need explicit Follow again. No chooser or permissions were added.

## Transport, lifecycle, and privacy

Isolated content scripts send only sanitized metadata to an in-memory service worker. There are no API permissions, storage, remote services, telemetry, fetch calls, or externally connectable API. Host access is limited to the listed origins; the extension CSP also disables extension-page network connections. Browser-owned tab URLs are examined only to enforce origin/identity constraints and are not forwarded or logged.

The ChorusGlyph bridge accepts same-window messages only on exact app origins. It allows only probe/snapshot requests, checks version/schema/request nonce, validates worker responses, and posts only to the exact origin. The worker checks extension sender ID, top-level frame, tab, and allowed sender origin. Bounds, allowed keys, freshness (15 seconds), session/revision order, per-tab invalidation of in-flight snapshots, and retired media sessions reject stale/replayed samples. Authoritative samples are requested from the current top frame only, checked against the browser-owned video identity; unsolicited content observations are acknowledged but never cached. The worker sends an internal retired-instance hint when a still-live SPA script needs to issue a new token after loading. A hint for an older instance cannot rotate a newer one. These checks keep extension metadata advisory; window.postMessage cannot authenticate against malicious JavaScript already running in the same app origin. No lyric loading or network authority is exposed through this channel.

While connected the frontend requests a fresh sample every 2.5 seconds, with bounded worker samples and a 1.8-second frontend response timeout. Media events coalesce notifications and rotate media instances at navigation/media-replacement boundaries. Native SPA navigation start suppresses transitional media until navigation finishes; URL and video-element changes are also detected when sampled. Same-video timestamp/playlist-query-only changes do not change the source. Tab removal/navigation invalidates cached entries and in-flight samples; stale metadata expires. Worker restarts resample open tabs using the frontend pin, preserving the source only while that exact content instance is valid. Content, bridge and worker installs are idempotent and dispose their listeners/timers; invalidated contexts fail without logging and require app/media-tab refresh. Transient worker errors remain retryable. Queries are bounded to 500 ms, media replies to 1,000 ms, a bridge reply to 1,600 ms, and concurrent worker snapshots to eight; forwarding never renews original sample age. Installation cannot be distinguished perfectly from disabled/blocked access, so the unavailable UI explains this ambiguity.

## Validation and manual follow-up

Run `npm test`, `npm run build`, `node extension/build.mjs`, `node extension/validate.mjs --built`, and `git diff --check` at the repository root. No dependency or deployment configuration change is needed.

Manual follow-up on Chrome and Edge is documented step by step in [Milestone 19B](../docs/milestone-19b-implementation.md). Spotify must remain unavailable. Never expand host permissions to make a failing selector appear supported.

## Browser timing follow (introduced in 17B; 19A/19B rules apply)

Rebuild with `node extension/build.mjs`, reload the unpacked extension in Chrome/Edge, and refresh both ChorusGlyph and media tabs. The message protocol is now version 2; old content scripts must be refreshed. The manifest permissions and origins are unchanged.

Manual timing remains the default. After loading/reviewing the correct timed lyrics and connecting the browser source, choose **Follow browser timing** in Active lyrics to associate that document with the current media instance. This does not search, load or change lyrics. Use **Use manual timing** to return to the existing preview controls. Confirming a lyric replacement does not silently bind the new document; follow it explicitly after reviewing correspondence to the recording.

The worker forwards the original content-script session, sample revision and observation timestamp separately from response-level timing. A cached reply cannot renew sample freshness. YouTube supplies native position/rate and conservative seeking/readiness information. The frontend anchors to authoritative seconds, interpolates only when advancing/rate are known, reanchors on newer snapshots and stops projecting after five seconds of sample age. The existing timing offset is subtracted for active-line selection. Missing positions remain missing, distinct from zero; missing duration is allowed.

Active lyrics distinguishes Manual timing, Following browser playback, Playback paused, Waiting for fresh playback data, Browser disconnected, and Timing association ended. Extension connection/detection is a separate status; ambiguous sources cannot be followed. Follow active line controls page scrolling only, independently of this clock. Song/title/session changes and disconnects detach the association and preserve the active lyrics. New media needs a new explicit association. No raw session identifiers or counters appear in the normal UI. LRCLIB's untimed results remain readable in Preview details and cannot be falsely synchronized or loaded as timed lyrics.

Polling is still nominally every 2.5 seconds. Pause/seek/navigation detection can lag until the next snapshot; seeking suppresses the old highlight once observed, and the next position replaces the anchor immediately. Hidden/suspended tabs can delay updates. Browser timing is not sample-accurate, and music-video intros/edits may require an offset or another lyric version. Spotify remains unsupported. Unrecognized UI or missing time stays unavailable. Windows companion synchronization is not implemented.

A live browser test is required before release: with the rebuilt extension, load two original LRC lines, connect a normal YouTube watch page, explicitly follow timing, verify line movement and offset, pause/resume, seek forward/backward, navigate to another video, close/reload the media tab and extension, and switch back to Manual. Confirm the old document survives every metadata transition and no LRCLIB request occurs until explicit Search LRCLIB. Test pending review/confirmation and untimed previews as well. Deterministic browser-transport integration tests do not replace these real-site checks.

## Milestone 19B rebuild/refresh requirement

The strict version-2 schema now accepts an optional opaque `session` pin on snapshot requests and a `selection-required` response. No URLs/tab IDs or new capabilities are exposed to the app. Old strict bridges can reject the new pin field, so mixed builds are unsupported and fail unavailable rather than switching a bound lyric source. Rebuild, reload the unpacked extension, and refresh ChorusGlyph plus every YouTube tab being used. This is also required after extension reload invalidates existing content scripts. Connect explicitly and choose Follow again after an ended association. Before an explicit full app refresh, keep your LRC/source text: active documents are in memory and may need reloading; this milestone does not add document persistence.

A worker restart is different from extension reload: while the page bridge and exact selected content instance remain valid, the next bounded poll can restore the same source without changing an existing valid association. Any intervening disconnect, changed document/media instance, missing source or stale-data failure follows the existing 19A rules; an ended association is never silently revived. Retired sessions remain rejected. Failed samples may use an existing metadata cache for at most its original 15-second lifetime; playback projection still expires after five seconds.

See the implementation record for reproduced regressions, current automated results, simulated versus real checks, limitations and exact manual lifecycle steps. No live behavior is implied by the build or unit-test results.
