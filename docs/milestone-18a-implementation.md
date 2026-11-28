# Milestone 18A — conservative romanized lyric readability

Date: 27 November 2026 (Asia/Manila).
Repository: C:/Users/Brian/Documents/GitHub/ChorusGlyph.
Branch: master. Starting HEAD: ca97cb072872338a5c2370bc7fd3b77cf5c8b425.
Work is uncommitted and unpushed. Existing 16A/17B/search-tolerance work is the baseline, not part of 18A.

## Capability check and evidence

Inspected installed Kuroshiro 1.2.1 normal/spaced implementations, patchTokens, public/local type surfaces and README; Kuromoji analyzer implementation/README; and pinyin-pro 3.29.5 declarations, README, full-line conversion and output middleware. No package was installed, updated or edited; no remote service was contacted. Local probes loaded the existing public/dict dictionary from disk.

Kuroshiro normal and spaced romaji modes apply the same full-line analyzer, patchTokens and pronunciation/reading conversion. The only mode difference is token joining. patchTokens merges contextual forms such as verb plus う and trailing small っ; therefore independently romanizing source tokens would be incorrect. 18A does not do that. It obtains the native whole-line spaced output and accepts only a monotonic exact match to raw with inserted ASCII spaces. Only inserted boundaries between letters are displayed, retaining existing whitespace and punctuation adjacency. Repeated substrings require no substring search. Source token surfaces must reconstruct the source exactly. Dictionary proper nouns, unknown Japanese words, mixed Latin/numeric scripts and combining/decomposed source forms fall back unchanged. Known loanwords remain whole according to the native tokenization. This is morphological token spacing, not a guarantee of linguistic words or correct names/readings.

Examples verified with the installed engine and repository dictionary:

| Source | Exact raw | Readable |
| --- | --- | --- |
| 青い朝が来る | aoiasagakuru | aoi asa ga kuru |
| 明日も歌おう | ashitamoutaō | ashita mo utaō |
| 走って行こう、また会おう！ | hashitteikō,mataaō! | hashitte ikō,mata aō! |
| コーヒーとコンピューター | kōhītokonpyūtā | kōhī to konpyūtā |
| 朝朝の光 | asaasanohikari | asa asa no hikari |

pinyin-pro's full-line `type: all` exposes origin, result and isZh after contextual pronunciation/tone processing. Accept it only when concatenated origins equal the exact source AND results joined with the provider separator equal the exact raw string. Non-Han results must equal their source. Preserve non-Han source runs, punctuation, original spaces, numbers and combining marks; retain pinyin syllable separation. For example, raw `H e l l o ， zhōng guó   1 2 3` can display as `Hello，zhōng guó 123` because source alignment proves precisely which spaces are provider separators. Intentional source `A B` remains `A B`. Chinese syllables are not merged into guessed words. Contextual 重庆银行 remains chóng qìng yín háng. Names retain existing provider readings; no surname algorithm is added.

Korean remains unchanged, preserving existing source spaces and not guessing unspaced words. The pre-existing provider lowercases its full raw output; restoring capitalization is outside this display-only milestone. Thai exposes only a plain string at the frontend and remains unchanged. No optional browser segmentation API is used or required.

## Implementation and preservation

`romanizedText` stays the exact raw provider string, in memory and the existing IndexedDB field. An optional `readableText` sidecar is the only new persisted representation. Provider IDs/versions, cache keys, database version, stores and existing entries are unchanged. No migration or cache rewrite occurs. New results may cache the sidecar. Legacy cache hits may compute it locally during explicit Romanize/Compare actions, without writing the entry or calling romanize again. Formatting errors/mismatches safely retain raw output. Display validation permits only ASCII-space differences.

Active lyrics and comparison default to Readable, with a clearly labeled Raw provider output option. Toggles select retained text only: no provider call, formatting call, cache write, network request, document replacement or clock rebind. Active readings preserve whitespace visually. Local edits remain verbatim in Readable and in the editor, independently of the current display mode. Raw mode shows retained provider output when available and labels the retained local edit; without raw data it explicitly labels the shown local edit as having no raw provider output. An explicit Romanize action can now obtain provider data for an edited line without replacing the edit. Fallback guidance appears once per panel.

Source lyric text, line IDs, timestamps, offsets, browser synchronization, manual timing, LRCLIB search/review/confirmation and extension behavior are unchanged. Browser playback tests exercise toggles on actual retained raw/readable strings while following and check line activation at the same offset-adjusted timestamp threshold.

## Exact 18A file scope

Modified relative to the saved pre-18A working-tree baseline:

- src/domain/romanization/japanese-romanizer.ts — optional full-line local display preparation.
- src/domain/romanization/japanese-romanizer-types.ts — native spaced-mode option.
- src/types/kuroshiro.d.ts — same existing native option in ambient declarations.
- src/domain/romanization/chinese-romanizer.ts — verified contextual source/output display alignment.
- src/domain/romanization/romanization-types.ts — optional readableText sidecar.
- src/domain/romanization/romanization-cache.ts — optional backward-compatible sidecar field.
- src/domain/romanization/romanizer-provider.ts — optional local display preparation for legacy cache hits.
- src/app/App.tsx — independent raw/readable/effective readings and reset wiring; preserve existing browser-follow integration.
- src/features/synced-lyrics/SyncedLyrics.tsx — local display selector and edit/raw distinction; preserve existing clock/offset logic.
- src/features/provider-comparison/ProviderComparison.tsx — local display selector, raw cache retention and legacy cache display preparation.
- src/styles/index.css — preserve active-reading whitespace and space the selector.
- src/test/japanese-romanizer.test.ts — account for optional native spaced conversion and prove formatting failure preserves raw.
- src/test/ProviderComparison.test.tsx — raw recovery, unchanged caches, legacy entry compatibility and zero reruns/network on toggles.
- src/test/SyncedLyrics.test.tsx — exact local edits and raw/editor distinction.
- src/test/App.browser-playback.test.tsx — display toggles preserve browser association, activation threshold, offset, raw cache values and zero network/provider/formatting calls.

Added:

- src/domain/romanization/romanization-display.ts — pure alignment/display helpers and safe legacy preparation.
- src/test/romanization-display.test.ts — valid/invalid alignment, contextual Chinese, punctuation, mixed scripts, names, marks, Korean/Thai fallback, malformed and empty data.
- src/test/japanese-display.integration.test.js — real installed Node engines and local dictionary. JavaScript keeps this Node-only test outside the browser TypeScript project without adding Node type dependencies.
- docs/milestone-18a-implementation.md — this record.

Pre-existing tracked changes in App.tsx, SyncedLyrics.tsx and SyncedLyrics.test.tsx were extended incrementally. App.browser-playback.test.tsx was already untracked and was extended. Other pre-existing tracked/untracked work remains intact; extension sources/manifests are unchanged. Companion contents were neither inspected nor modified. Secrets, environment files, proxy/deployment configuration and package manifests/lockfile were not edited. Required builds regenerate ignored frontend/extension output and compiler caches only.

## Validation actually run

- Initial targeted suite: 66 tests across 7 files passed.
- Full suite before final two additional edge cases: 316 tests across 41 files passed.
- Installed compiler `./node_modules/.bin/tsc.cmd -b`: passed after correcting a test fixture literal and keeping the Node-only integration test in JavaScript. The initial compiler attempt exposed those test-only issues; no missing packages were installed.
- `npm run build`: passed (92 modules; main JS 692.37 kB, gzip 267.25 kB).
- `node extension/build.mjs`: passed.
- `node extension/validate.mjs`: passed.
- `node extension/validate.mjs --built`: passed.

Final checks: `npm run test` passed 318 tests across 41 files after the final edge cases; the installed TypeScript compiler passed again. `git diff --check` and `git diff --cached --check` both passed. A separate trailing-whitespace/EOF review passed for all 19 18A files, including all four new files. SHA-256 comparison against the saved pre-18A source baseline confirms exactly the 15 existing files listed above changed; the other 117 baseline source/documentation/extension/package files remain byte-identical. No live browser/site or Spotify check was performed; deterministic browser-transport tests do not establish current live-site compatibility.

## Limitations

Native Japanese tokenization and pronunciation remain dictionary-dependent, with conservative whole-line fallbacks for proper nouns, unknown words, mixed scripts and decomposed marks. Existing spaced text is retained; punctuation is not restyled. Chinese improves source-aligned mixed-script presentation, not word-level Chinese segmentation. Old raw strings incompatible with the current local formatter remain unchanged. Korean and Thai joined output cannot safely be split under this milestone's evidence. Extra local analysis occurs during explicit generation/comparison or a legacy cache hit, never during a display toggle. No provider algorithm, media transport or timing contract was rewritten.

## Final Git state

Branch and full HEAD remain master at ca97cb072872338a5c2370bc7fd3b77cf5c8b425. Nothing is staged, committed or pushed. There are 21 modified tracked files: the original 10 plus 11 newly modified tracked files for 18A. The other four existing 18A modifications overlap baseline App, SyncedLyrics, SyncedLyrics tests and the already-untracked browser playback test. Four new 18A files were added. All previous untracked work is retained.

```text
 M src/app/App.tsx
 M src/domain/now-playing/now-playing-types.ts
 M src/domain/romanization/chinese-romanizer.ts
 M src/domain/romanization/japanese-romanizer-types.ts
 M src/domain/romanization/japanese-romanizer.ts
 M src/domain/romanization/romanization-cache.ts
 M src/domain/romanization/romanization-types.ts
 M src/domain/romanization/romanizer-provider.ts
 M src/features/lyric-suggestions/LyricSuggestions.tsx
 M src/features/lyrics-source/LyricsSourcePanel.tsx
 M src/features/lyrics-source/lrclib-result-review.ts
 M src/features/now-playing/WindowsCompanionPanel.tsx
 M src/features/provider-comparison/ProviderComparison.tsx
 M src/features/synced-lyrics/SyncedLyrics.tsx
 M src/styles/index.css
 M src/test/LyricsSourcePanel.test.tsx
 M src/test/ProviderComparison.test.tsx
 M src/test/SyncedLyrics.test.tsx
 M src/test/japanese-romanizer.test.ts
 M src/test/lrclib-result-review.test.ts
 M src/types/kuroshiro.d.ts
?? companion/
?? docs/lrclib-search-tolerance.md
?? docs/milestone-16a-implementation.md
?? docs/milestone-17a-playback-sync-feasibility.md
?? docs/milestone-17b-browser-sync-implementation.md
?? docs/milestone-18a-implementation.md
?? extension/
?? src/domain/lyrics-candidates/browser-extension-candidate.ts
?? src/domain/lyrics/lrclib-search-normalization.ts
?? src/domain/now-playing/browser-extension-protocol.ts
?? src/domain/now-playing/browser-extension-source.ts
?? src/domain/now-playing/playback-clock.ts
?? src/domain/romanization/romanization-display.ts
?? src/features/now-playing/BrowserExtensionPanel.tsx
?? src/test/App.browser-extension.test.tsx
?? src/test/App.browser-playback.test.tsx
?? src/test/BrowserExtensionPanel.test.tsx
?? src/test/browser-extension-candidate.test.ts
?? src/test/browser-extension-fixtures.ts
?? src/test/browser-extension-protocol.test.ts
?? src/test/browser-extension-source.test.ts
?? src/test/extension-background.test.ts
?? src/test/extension-bridge.test.ts
?? src/test/extension-build.test.ts
?? src/test/extension-media-readers.test.ts
?? src/test/japanese-display.integration.test.js
?? src/test/lrclib-search-normalization.test.ts
?? src/test/playback-clock.test.ts
?? src/test/romanization-display.test.ts
```
