# Milestone 19A follow-up — Viewport navigation and active-line following

## Starting state and causes

Inspected ancestor/repository AGENTS.md locations (none applicable), Git status, HEAD, the 19A implementation record, App, source/review components, lyric rows, CSS, and existing UI tests before implementation. Started with a clean index and working tree on master at a96af492c171dff37aa966b2e9d8dc2ad614d736 (Improved UI), tracking origin/master. The earlier 19A work was already committed in this checkout; the Romanize fix remains in history at 2d5434a7e1d5eaacae9aaf4a123a1f827b2944f4. No unrelated work was present in Git status; companion/ was neither inspected nor modified.

LRCLIB results render inline below the long source form, in the persistent Lyric sources disclosure. Select lyrics replaces the result cards with an inline confirmation section. These are not modal dialogs; no dialog/focus trap was introduced. Previously results had no viewport reveal, confirmation relied on native focus scrolling, and confirming replacement returned focus to Search rather than the active lyric workspace. Active rows were highlighted from the existing clock/offset calculation but had no scrolling behavior.

## Interaction changes

- Explicit tool-opening actions reveal and focus their existing disclosure summary only when it needs page repositioning. Direct interactions in secondary tools pause optional lyric following.
- Each explicit search owns one reveal intent. Results (including no results) or an actionable error reveal once after that current request finishes. The heading/alert receives focus without native scrolling; page geometry is measured against the full result section so the heading is not stranded at the bottom of the screen.
- Wheel/touch/pointer input, keyboard navigation, focus changes, page scrolling, other tool navigation, closing tools, cancellation, field edits, superseding requests, and unmounting suppress or invalidate late reveals. Completed results remain available inline if the user moves elsewhere. Background detection and rerenders do not trigger reveals.
- Select lyrics focuses/reveals the inline confirmation; Cancel restores its Select lyrics trigger. Explicit confirmation focuses/reveals the active workspace. Local loading similarly reveals the workspace unless the user navigated away while it was loading. Preview details reveals newly opened preview text without trapping focus.
- Follow active line is a separate, default-off checkbox near the lyric controls. It explains that it scrolls lyrics as playback advances; untimed lyrics show an unavailable state. It follows the existing highlighted row for either manual preview or browser timing without modifying either clock, offsets, or association rules.
- Following measures the complete source/reading row on active-row changes and explicit enable/resume only. It keeps nearby rows within the central viewport band, top-aligns rows taller than the viewport, and handles seeks, repeated timestamps, first/last rows and missing active rows without changing the existing highlight selection.
- Wheel, touch start, scrollbar pointer input, keyboard page scrolling, and unowned scroll events pause following. Its own animation scroll events are excluded using an animation ownership flag, scrollend, and a bounded timeout fallback. Opening tools/results/review has priority. Reading editors pause following; other focused interactive controls are protected if repositioning would take them out of view. Resume is explicit and restores focus to the checkbox; row changes never move focus. The opt-in checkbox is exempt from focus protection so it can remain focused while following advances.
- Document replacement turns following off and clears transient state, including when returning to a previous document object. Reduced-motion preference selects immediate scrolling. All added scrolling targets the normal page, with no nested scroll panels, new sticky elements, or dependencies.

## Changed files

- src/shared/ui/workspace-navigation.ts (new): page reveal geometry, reduced-motion behavior, explicit navigation signal, per-request intent watcher.
- src/features/synced-lyrics/use-active-line-follow.ts (new): display-only following and pause/resume lifecycle.
- src/features/synced-lyrics/SyncedLyrics.tsx: checkbox/help/recovery and complete row refs; existing clocks, readings, editor behavior and Romanize remain intact.
- src/features/lyrics-source/LyricsSourcePanel.tsx: request-specific results/errors and local-load reveal intent; stop refocusing Search after confirmed replacement.
- src/features/lyrics-source/LrclibResultReview.tsx: inline confirmation, cancellation and preview navigation.
- src/app/App.tsx: tool navigation and post-load workspace focus/reveal.
- src/styles/index.css: compact wrapping follow controls and scoped checkbox sizing.
- src/test/WorkspaceNavigation.test.tsx (new): 27 regression cases covering reveal lifecycle, stale/dismissed/current requests, errors, focus, reduced motion, following, scrolling inputs, document changes, editing, repeated timestamps, tall rows and no active line.
- src/test/LyricsSourcePanel.test.tsx: updated loaded-workspace navigation contract assertions.
- docs/milestone-19a-follow-up.md: this record.

## Validation actually performed

- npm test: 371 tests passed across 44 files.
- .\node_modules\.bin\tsc.cmd -b: passed with the installed compiler.
- npm run build: passed (TypeScript and production Vite bundle).
- git diff --check: passed. New files separately checked for trailing whitespace and final newlines.
- Extension checks were not rerun: no shared protocol or extension code changed. Existing extension unit tests ran within the full suite.

Actual browser page scrolling was inspected at 1440×900 and 1366×768 desktop sizes and 390×844 mobile. A temporary local fixture rendered the actual App and simulated LRCLIB responses with a three-second delay; it was removed afterward. Checks covered long wrapped pasted lyrics, central positioning during manual preview, keyboard and actual wheel scrolling away, explicit resume, normal focus continuity, expanded source/connection tools, results/review during advancing preview, inline confirmation/cancel/confirmed replacement, and suppression of a late reveal after navigating to Tools. Mobile results and confirmation settled near the viewport top. The first lyric rows remained visible after confirmation; no horizontal overflow was observed. A browser-found oversized checkbox was corrected and rechecked at 20×20 pixels. Screenshots are outside the repository in the task outputs/milestone-19a-follow-up folder.

Playback was local manual preview; LRCLIB responses were simulated, not sent to the remote service. No live YouTube verification, native touchscreen gesture test, OS reduced-motion switch, screen-reader speech test, or exhaustive browser/scrollbar test was performed. Reduced-motion, touch and scrollbar inputs have automated regression coverage. Actual mobile virtual-keyboard resizing and platform-specific momentum scrolling remain manual checks. The bounded animation timeout is a fallback for browsers without scrollend. There are no modal dialogs in this workflow, so modal positioning/containment was not applicable.

The existing 19A status/association implementation, raw/readable provider data, corrections, cache paths, lyric timing, extension protocol, dependencies and protected configuration remain unchanged. No commit or push was performed.
