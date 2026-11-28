# Milestone 18B — everyday-use UI

Date: 28 November 2026 (Asia/Manila).
Repository: C:/Users/Brian/Documents/GitHub/ChorusGlyph.
Branch: master. HEAD: ca97cb072872338a5c2370bc7fd3b77cf5c8b425.
No applicable AGENTS.md was found in the inspected ancestors or repository tree, excluding companion and dependencies. The existing 16A/17B/search-tolerance/18A working tree is the baseline. Everything remains uncommitted and unpushed.

## Layout and wording

Active lyrics now lead the DOM and workspace. The compact header offers Load lyrics, Tools and Compare readings shortcuts. On screens at least 960 CSS px wide, mounted secondary tools sit in a 350 px column beside the lyrics. Below that breakpoint the tools follow the lyric document in the normal page flow; header shortcuts open and focus the appropriate disclosure without scrolling through the entire lyric document manually.

Native details/summary controls expose expanded/collapsed state and support Enter/Space. Lyric sources, song connection and comparison remain mounted when closed, preserving draft text, selected files, query fields, comparison results, reading display choices and source/playback instances. A resize never programmatically closes tools or hides their focused inputs. Preparing a lyric search explicitly opens the source panel before its existing search-button focus behavior. Loading does not automatically collapse panels.

Preview play/restart and Readable/Raw stay directly above the rows. Timing offset and language controls live in a nearby closed Timing & reading settings disclosure. Repeated guidance and diagnostics move into help disclosures. Source and timing mode stay compact and visible. Source errors or pending lyric replacement confirmation have a visible Review lyric source notice when that panel is closed; reading errors stay above the lyric rows. Required confirmation actions and all existing loading/search handlers remain intact.

Empty lyric documents show a compact starting message and Load lyrics action, without disabled preview/display/settings clutter. Existing sample lyrics remain the production startup behavior. Active lines have a border, underline, font emphasis and aria-current in addition to color. A skip link targets the lyrics, focus remains visible, and existing reduced-motion styles are preserved. No sticky overlays, nested scrolling areas or fixed-height workspace were introduced. Long source/reading text wraps within the page.

The presentation does not change provider algorithms, raw/readable data, local overrides, cache/persistence, timing calculations or source/media transport. A simulated demo is labeled Demo · not connected instead of implying a live Windows connection.

## Exact 18B file scope

Modified relative to the saved pre-18B working-tree baseline:

- src/app/App.tsx — lyrics-first grid, persistent tool disclosures, header/skip navigation, compact connection label and source-attention notice. Existing source, romanization, cache and media handlers are retained.
- src/features/synced-lyrics/SyncedLyrics.tsx — compact heading/status/toolbar, reading/timing settings disclosure, visible errors, empty starting point and non-color active-line semantics. Clock/offset calculations and handlers are unchanged.
- src/features/lyrics-source/LyricsSourcePanel.tsx — shorter visible wording, optional search help, compact paste field and presentation-only attention callback. Search/load/review logic is unchanged.
- src/features/now-playing/WindowsCompanionPanel.tsx — optional help/demo disclosure and shorter introductory text only; no Windows timing/source behavior changes.
- src/features/now-playing/BrowserExtensionPanel.tsx — supported-player/privacy help disclosure only; no extension transport or controls behavior changes.
- src/features/provider-comparison/ProviderComparison.tsx — shorter secondary presentation and optional help; generation/cache logic is unchanged.
- src/styles/index.css — responsive main/sidebar layout, compact spacing, wrapping, empty-state hiding, disclosure touch targets, focus and active-line treatment.
- src/test/App.test.tsx — explicit tool opening and preservation assertions that compare lyric content independently from the changing connection label.
- src/test/App.browser-extension.test.tsx — open the visible source/connection tools in existing workflows.
- src/test/App.browser-playback.test.tsx — open visible controls and prove disclosure changes preserve browser binding, active lines, offsets, retained readings/cache values and zero extra provider/network calls.

Added:

- src/test/EverydayLayout.test.tsx — seven UI cases covering collapsed-but-mounted tools, draft/file/focus preservation, comparison results without reruns, unsaved/saved reading edits, source errors and pending confirmation, manual playback continuity, and compact empty state.
- docs/milestone-18b-implementation.md — this report and final Git inventory.

Existing modifications and untracked files were preserved. No companion contents, secrets, environment files, proxy/deployment configuration, dependencies or extension implementation files were edited. Temporary local preview fixtures (including a copy of the saved pre-18B source) were verified as task-created and removed before final tests. Browser tabs and the temporary Vite server were closed afterward.

## Validation actually performed

- Full suite: 325 tests across 42 files passed (318 tests across 41 files before 18B).
- Installed compiler: ./node_modules/.bin/tsc.cmd -b passed. The initial compiler check caught unsupported exact options in new Testing Library role queries; those test-only options were corrected without packages.
- npm run build passed: 92 modules, main JS 694.56 kB / 267.76 kB gzip; CSS 35.75 kB / 7.53 kB gzip.
- Production code was unchanged after that build; the final test addition covers manual preview continuity.
- Closing Git whitespace, new-file whitespace and source-baseline preservation checks are recorded below.

Actual in-app-browser inspection used requested CSS viewports, not unit-test geometry:

| Viewport | First lyric row before | First lyric row after | Horizontal page overflow after |
| --- | --- | --- | --- |
| 1440 × 900 | about 1681 px | about 360 px | none |
| 1366 × 768 | about 1681 px | about 360 px | none |
| 390 × 844 | about 2634 px | about 441 px | none |

All four original demo rows were visible in the initial loaded view at the requested sizes, without opening setup. Before captures were also reproduced from a temporary copy of the exact saved source baseline. Screenshots are content captures; the in-app browser may exclude scrollbar/window edges from the JPEG crop, so pixel dimensions can differ slightly from the separately verified CSS viewport.

Browser checks additionally covered native Enter/Space disclosure operation, Tab into source input, visible focus outline, retained focused draft across mobile/desktop resizing, long unbroken mixed-script lyrics, open secondary tools, source validation errors and the collapsed-source review notice. Expanded tools reflowed without horizontal overflow at 720 × 450 and 320 × 844.

A temporary isolated local fixture rendered the real SyncedLyrics and LyricsSourcePanel for empty and injected browser-clock states. The empty action opened source entry. Explicit browser-follow displayed Synced, Paused, Waiting for position during seeking, Stale media data after sample expiry, and the disconnected recovery notice while retaining lyrics. These are simulated local observations, not live YouTube/Spotify playback verification. The existing deterministic transport tests also passed.

Before/after and supporting screenshots are saved outside the repository in this chat's outputs/milestone-18b folder.

## Limits

The in-app browser's zoom shortcut did not change page zoom. Actual browser 200% zoom and text-only zoom remain unverified; 720 px and 320 px reflow were checked directly. Reduced-motion rules were preserved but an OS/browser reduced-motion preference was not toggled. No live media site, real extension installation, Windows companion, or remote LRCLIB request was exercised. LRCLIB confirmation/preservation behavior was tested using deterministic mocked results. Long lyric documents intentionally use ordinary page scrolling, with header shortcuts to their tools.

## Closing checks and final Git status

Both `git diff --check` and `git diff --cached --check` passed. Separate trailing-whitespace/EOF review passed for all 12 milestone files, including the new test and this document. SHA-256 comparison confirms exactly the 10 existing files listed above changed; all other 126 baseline source/documentation/extension/package files remain byte-identical. The installed compiler passed again after the final manual-preview test.

Final state: master at ca97cb072872338a5c2370bc7fd3b77cf5c8b425, nothing staged, committed or pushed. There are 22 modified tracked files (the pre-existing 21 plus App.test.tsx). All previous untracked work is retained; 18B adds EverydayLayout.test.tsx and this report.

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
 M src/test/App.test.tsx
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
?? docs/milestone-18b-implementation.md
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
?? src/test/EverydayLayout.test.tsx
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
