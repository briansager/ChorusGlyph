# LRCLIB noisy-metadata search tolerance

Implemented in the GitHub checkout on master. No staging, commit or push.

## Exact files changed for this milestone

- src/domain/lyrics/lrclib-search-normalization.ts (new)
- src/features/lyrics-source/LyricsSourcePanel.tsx
- src/features/lyrics-source/lrclib-result-review.ts
- src/test/lrclib-search-normalization.test.ts (new)
- src/test/LyricsSourcePanel.test.tsx
- src/test/lrclib-result-review.test.ts
- src/test/App.browser-extension.test.tsx
- docs/lrclib-search-tolerance.md (new)

These eight files are additional work on top of the existing uncommitted Milestone 16A implementation. The browser-extension session fix and its tests are unchanged.

## Inspection and behavior

Inspected the LRCLIB search/get client, legacy loading adapter, candidate model and normalization, prepared-search reducer, App candidate-to-panel wiring, local record-to-LyricsDocument conversion, review state, duplicate fingerprinting, ranking and associated tests before editing.

The new pure search-text module is separate from candidate metadata normalization. It applies Unicode NFKC, consistent dash punctuation and whitespace to a copy. It removes exact upload-only bracket annotations (including before musical versions), recognized trailing upload labels, bounded uploader-plus-video labels, and exact supplied uploader suffixes. Supported labels include Official Video/Audio, Music Video, Lyric/Lyrics Video, Visualizer, MV, Full Video, HD/4K, Short Film with contributor credits, and a small explicit list of YouTube promotion labels. It does not split artist/title strings or infer missing metadata. Unknown suffixes are retained. URLs and titles containing only upload labels or punctuation produce no query.

Live, Remix, Acoustic, Instrumental, Karaoke, Radio Edit, Extended Mix, OST/version annotations, named session/edition/recording qualifiers, ampersands and featuring text remain in search titles. Japanese quotes remain; full-width Latin characters and brackets normalize on the search copy. Japanese titles with Latin aliases retain the alias in the first query.

Original title and artist stay in candidate display and the prepared reference snapshot. The prepared form contains separately normalized text, is labeled accordingly, and remains editable. The panel also displays the original detected metadata and lists every attempted query. Result/confirmation display retains LRCLIB's original record text. Confirm replacement still loads only the explicitly chosen document through onLoaded.

## Request contract

Detection makes zero LRCLIB requests. Prepare lyric search fills/focuses the form and makes zero requests. Only the explicit Search LRCLIB handler executes this bounded plan:

1. Cleaned title and cleaned supplied artist, if available.
2. For CJK titles with a Latin parenthetical alias, a variant without that annotation, preserving recognized musical/version/featuring qualifiers and the same artist constraint.
3. If an artist was supplied, the first cleaned title without an artist constraint. A browser channel can differ from a performer; this fallback omits a constraint and never invents an artist.

There are at most three requests per click, often fewer. A fallback starts only after the previous query returns an empty result array (including the client's existing 404-to-empty handling). The first nonempty result set stops the loop, even if those records contain untimed lyrics. Network, rate-limit, server and malformed-response errors stop immediately without retries. Edits, cancellation, newer preparation/searches, local loading and unmount invalidate older runs; late empty responses cannot start more fallback requests and late results cannot restore an obsolete review. Already-started HTTP requests are not aborted; their late replies are ignored, as in the existing workflow.

The low-level LRCLIB client remains a single-request transport. The legacy getLyrics adapter is unchanged. No provider, endpoint, credential, telemetry, source application name, URL or arbitrary page text was added to query construction. Only the reviewed title/artist form fields are used. Duration is not transmitted or used as a rejection filter; it remains a local ranking hint. Album/language comparison remains local.

## Review and duplicates

Title comparison and duplicate fingerprints use upload-cleaned title text, retaining musical/featuring/version labels. An upload suffix difference alone no longer incurs a title mismatch. Identical lyric content and metadata can group across record IDs and upload-decorated titles; different timings, lyric text, artists, albums, durations, languages and musical versions stay separate. No result is automatically selected or loaded. Empty results/errors retain active lyrics and expose Search again, Use manual input and Import local LRC.

## Validation and limits

- Full suite: 270 tests across 37 files passed (43 additional cases over the 227-test baseline).
- npx tsc -b: passed.
- npm run build: passed; existing large-chunk warning remains (about 684 kB main JavaScript, 264 kB gzip).
- git diff --check and separate whitespace checks for added files: passed.
- Coverage includes both requested title examples, all required musical qualifiers, featuring/ampersands, full-width/Japanese punctuation, missing artists, clean and unusable metadata, query sequencing/bounds, no retries on errors, cancellation of future fallback requests, active-document preservation, upload-tolerant grouping and duration ranking. Existing companion, Windows/manual/local loading, extension-session and explicit confirmation tests also pass. The new App test preserves the original noisy browser candidate while preparation performs no fetch.

Normalization is deliberately heuristic and not a lyric-match guarantee. Unknown upload labels/localized promotional text and nested bracket annotations may remain. A Latin annotation can be an alias or a named edition; recognized recording qualifiers are retained, the first query keeps the annotation, and all fallback results still require review and confirmation. Artist-free fallback can broaden results; the attempted query and metadata differences are visible. No real LRCLIB traffic or post-change live browser compatibility claim is needed for these deterministic tests. There are no new dependencies, permissions, services, background searches, persistence rules or unrelated UI changes.
