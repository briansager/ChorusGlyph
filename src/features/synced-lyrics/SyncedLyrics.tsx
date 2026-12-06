import { useActiveLineFollow } from './use-active-line-follow'
import { browserTimingPresentation } from './browser-timing-presentation'
import type { BrowserExtensionStatus } from '../../domain/now-playing/browser-extension-source'
import { displayRomanization } from '../../domain/romanization/romanization-display'
import { hasTimedLyrics, type BrowserPlaybackClock } from '../../domain/now-playing/playback-clock'
import type { LyricsDocument } from '../../domain/lyrics/lyrics-types'
import { Icon } from '../../shared/ui/Icon'
import { languageProviderLabel } from '../../shared/ui/provider-labels'
import { useEffect, useRef, useState } from 'react'
import type { LyricLine } from '../../domain/lyrics/lyric-types'
import { ManualTimer } from '../../domain/now-playing/manual-timer'
import { clampTimingOffset, MAX_TIMING_OFFSET, MIN_TIMING_OFFSET, TIMING_OFFSET_STEP } from '../../domain/now-playing/timing-offset'

type SyncedLyricsProps = {
  onOpenSources?: () => void
  connectionLabel?: string
  document?: LyricsDocument
  playbackClock?: BrowserPlaybackClock
  browserStatus?: BrowserExtensionStatus
  onBrowserConnection?: () => void
  onReconnectBrowser?: () => void
  onFollowBrowserTiming?: () => void
  onManualTiming?: () => void
  lines: LyricLine[]
  timer?: ManualTimer
  providerRomanizedLines?: Record<string, string>
  readableLines?: Record<string, string>
  romanizedLines?: Record<string, string>
  editedLines?: Record<string, boolean>
  cachedLines?: Record<string, boolean>
  isRomanizing?: boolean
  romanizationError?: string
  onRomanize?: () => void
  romanizationProviderId?: string
  romanizationOptions?: Array<{ id: string; displayName: string; version?: string }>
  onRomanizationProviderChange?: (providerId: string) => void
  onReadingOverrideChange?: (lineId: string, readingText: string) => void | Promise<void>
  timingOffset?: number
  onTimingOffsetChange?: (offset: number) => void
}

function getActiveLineId(lines: LyricLine[], currentTime: number, timingOffset: number): string | undefined {
  const adjustedTime = currentTime - timingOffset
  return lines.find(
    (line) => adjustedTime >= line.startTime && (line.endTime === undefined || adjustedTime < line.endTime),
  )?.id
}

function isValidOffsetEntry(value: string): boolean {
  const number = Number(value)
  const steps = (number - MIN_TIMING_OFFSET) / TIMING_OFFSET_STEP
  return value.trim() !== '' && Number.isFinite(number) && number >= MIN_TIMING_OFFSET && number <= MAX_TIMING_OFFSET && Math.abs(steps - Math.round(steps)) < 0.00001
}

export function SyncedLyrics({
  onOpenSources,
  connectionLabel,
  document,
  playbackClock,
  browserStatus,
  onBrowserConnection,
  onReconnectBrowser,
  onFollowBrowserTiming,
  onManualTiming,
  lines,
  timer,
  romanizedLines = {},
  providerRomanizedLines = {},
  readableLines = {},
  editedLines = {},
  cachedLines = {},
  isRomanizing = false,
  romanizationError,
  onRomanize,
  romanizationProviderId = '',
  romanizationOptions = [],
  onRomanizationProviderChange,
  onReadingOverrideChange,
  timingOffset = 0,
  onTimingOffsetChange,
}: SyncedLyricsProps) {
  const timerRef = useRef<ManualTimer | null>(null)
  if (!timerRef.current) timerRef.current = timer ?? new ManualTimer()

  const [currentTime, setCurrentTime] = useState(() => timerRef.current?.getCurrentTime() ?? 0)
  const [playing, setPlaying] = useState(false)
  const [editingLineId, setEditingLineId] = useState<string>()
  const [readingDisplay, setReadingDisplay] = useState('readable')
  const [draftReading, setDraftReading] = useState('')
  const followButton = useRef<HTMLButtonElement>(null)
  const manualButton = useRef<HTMLButtonElement>(null)
  const timingStatus = useRef<HTMLParagraphElement>(null)
  const timingFocus = useRef<'manual' | 'follow' | undefined>(undefined)
  const [offsetDraft, setOffsetDraft] = useState(timingOffset.toFixed(2))
  useEffect(() => setOffsetDraft(timingOffset.toFixed(2)), [timingOffset])
  const offsetValid = isValidOffsetEntry(offsetDraft)

  useEffect(() => {
    let frameId: number | undefined

    const update = () => {
      setCurrentTime(timerRef.current?.getCurrentTime() ?? 0)
      if (timerRef.current?.isPlaying()) {
        frameId = requestAnimationFrame(update)
      }
    }

    if (playing) frameId = requestAnimationFrame(update)

    return () => {
      if (frameId !== undefined) cancelAnimationFrame(frameId)
    }
  }, [playing])

  const [, redrawClock] = useState(0)
  useEffect(() => {
    if (!playbackClock) return
    let frame: number
    const update = () => { redrawClock(value => value + 1); frame = requestAnimationFrame(update) }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [playbackClock])
  // Stop the separate manual preview when explicitly entering browser-follow mode.
  if (document) playbackClock?.documentChanged(document)
  const view = playbackClock?.getView()
  const external = Boolean(view && view.status !== 'Manual timing')
  useEffect(() => {
    if (external) { timerRef.current?.pause(); setPlaying(false) }
  }, [external])
  const displayTime = external ? view?.position : currentTime
  const timed = document ? hasTimedLyrics(document) : lines.length > 0 && lines.every(line => Number.isFinite(line.startTime))
  const activeLineId = timed && displayTime !== undefined ? getActiveLineId(lines, displayTime, timingOffset) : undefined
  const lineFollow = useActiveLineFollow(document ?? lines, activeLineId, timed, Boolean(editingLineId))
  const timing = browserTimingPresentation(timed, browserStatus, view)
  const associatedTitle = view?.following ? playbackClock?.getAssociatedTitle() : undefined
  const detectedTitle = !view?.following && browserStatus?.status === 'song-detected' && browserStatus.media?.sourceSite === 'youtube' ? browserStatus.media.title : undefined
  useEffect(() => {
    const requested = timingFocus.current
    if (!requested) return
    timingFocus.current = undefined
    if (requested === 'manual' && view?.following) manualButton.current?.focus()
    else if (requested === 'follow' && !external) {
      if (followButton.current && !followButton.current.disabled) followButton.current.focus()
      else timingStatus.current?.focus()
    }
  })

  const togglePlayback = () => {
    if (timerRef.current?.isPlaying()) {
      timerRef.current.pause()
      setCurrentTime(timerRef.current.getCurrentTime())
      setPlaying(false)
    } else {
      timerRef.current?.play()
      setPlaying(true)
    }
  }

  const reset = () => {
    timerRef.current?.reset()
    setCurrentTime(0)
    setPlaying(false)
  }

  return (
    <section tabIndex={-1} id="active-lyrics" className="rounded-2xl border border-blue-800/60 bg-slate-950/70 p-5 sm:p-7" aria-label="Synchronized lyrics">
      <div className="lyric-heading">
        <div>
          <h2><Icon name="lyrics" />Active lyrics</h2>
          <p className="active-title">{document?.title}{document?.artist ? ` · ${document.artist}` : ''}</p>
          <p hidden={!lines.length} className="lyric-source">Source: {({ sample: 'Sample · Original demo lyrics', 'paste-text': 'Pasted text', 'lrc-file': 'Local LRC file', lrclib: 'LRCLIB' } as Record<string, string>)[document?.sourceId ?? 'sample'] ?? document?.sourceId}</p>
        </div>
        <output hidden={!lines.length} className="rounded-lg bg-slate-800 px-3 py-2 font-mono text-sm text-blue-200" aria-label="Current timer position" aria-live="off" role="timer">
          {displayTime === undefined ? '—' : displayTime.toFixed(2) + 's'}
        </output>
      </div>

      <div hidden={!lines.length} className="sync-summary" aria-label="Lyric synchronization">
        <div className="timing-state">
          <p ref={timingStatus} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true">{timing.label}</p>
          {connectionLabel && !browserStatus && <span className="connection-state">Media: {connectionLabel}</span>}
        </div>
        <div className="timing-actions">
          {!view?.following && <button ref={followButton} type="button" disabled={!timing.canFollow || !onFollowBrowserTiming} aria-describedby="browser-timing-help" onClick={() => { if (followButton.current === globalThis.document.activeElement) timingFocus.current = 'manual'; onFollowBrowserTiming?.() }}>Follow browser timing</button>}
          {external && <button ref={manualButton} type="button" disabled={!onManualTiming} onClick={() => { if (manualButton.current === globalThis.document.activeElement) timingFocus.current = 'follow'; onManualTiming?.() }}>Use manual timing</button>}
          {!view?.following && !timing.canFollow && (timing.recovery === 'connect' && onReconnectBrowser
            ? <button type="button" onClick={onReconnectBrowser}>Connect browser</button>
            : timing.recovery && onBrowserConnection ? <button type="button" onClick={onBrowserConnection}>Browser connection</button> : null)}
        </div>
        {timing.help && <p id="browser-timing-help" className="timing-help">{timing.help}</p>}
        {associatedTitle && <p className="timing-song">Associated YouTube: {associatedTitle}</p>}
        {detectedTitle && <p className="timing-song">Detected YouTube: {detectedTitle}</p>}
      </div>
      {onRomanize && (
        <div hidden={!lines.length} className="romanization-toolbar" role="group" aria-label="Generate readings">
          {onRomanizationProviderChange && (
            <label className="reading-language">
              <span>Reading language</span>
              <select
                aria-label="Reading language"
                value={romanizationProviderId}
                onChange={(event) => onRomanizationProviderChange(event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/30"
              >
                {romanizationOptions.map((option) => (
                  <option key={option.id} value={option.id}>{languageProviderLabel(option.id, option.displayName)}</option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={onRomanize}
            disabled={isRomanizing || !lines.length}
            aria-busy={isRomanizing}
            aria-describedby={romanizationError ? 'romanization-error' : undefined}
            className="primary"
          >
            {isRomanizing ? 'Romanizing…' : romanizationError ? 'Retry romanization' : 'Romanize'}
          </button>
          {Object.values(romanizedLines).some(reading => typeof reading === 'string' && reading.trim()) && <span className="helper" role="status">Readings available</span>}
        </div>
      )}
      <div hidden={!lines.length} className="lyrics-toolbar">
        <button
          type="button"
          onClick={togglePlayback}
          disabled={external || !timed}
          className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-300"
        >
          <Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause lyric preview' : 'Start lyric preview'}
        </button>
        <button
          type="button"
          onClick={reset}
          disabled={external || !timed}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-blue-500 hover:text-blue-200 focus:outline-none focus:ring-2 focus:ring-blue-300"
        >
          <Icon name="retry" />Restart preview
        </button>
        <div className="reading-display-controls">
          <label>Reading display <select aria-label="Active lyrics reading display" value={readingDisplay} onChange={event => setReadingDisplay(event.target.value)}>
            <option value="readable">Readable</option><option value="raw">Raw provider output</option>
          </select></label>
        </div>
      </div>
      <div hidden={!lines.length} className="line-follow-controls" ref={lineFollow.controls}>
        <label><input type="checkbox" checked={lineFollow.enabled} disabled={!timed} aria-describedby="line-follow-help" onChange={event => lineFollow.toggle(event.target.checked)} /> Follow active line</label>
        <span id="line-follow-help">{!timed ? 'Unavailable for untimed lyrics.' : 'Scrolls lyrics as playback advances.'}</span>
        {lineFollow.paused && <><span role="status">{lineFollow.paused}</span><button type="button" onClick={lineFollow.resume}>Resume following</button></>}
      </div>
      <details hidden={!lines.length} className="reading-settings">
        <summary>Timing &amp; reading settings</summary>
        <div className="settings-content">
          {onTimingOffsetChange && (
            <div className="timing-controls">
              <label htmlFor="timing-offset" className="text-sm text-slate-300">
                Timing offset: <span className="font-mono text-blue-200">{timingOffset >= 0 ? '+' : ''}{timingOffset.toFixed(2)}s</span>
              </label>
              <input
                id="timing-offset"
                aria-label="Timing offset"
                type="range"
                min={MIN_TIMING_OFFSET}
                max={MAX_TIMING_OFFSET}
                step={TIMING_OFFSET_STEP}
                value={timingOffset}
                onChange={(event) => onTimingOffsetChange(clampTimingOffset(Number(event.target.value)))}
                className="min-w-40 flex-1 accent-blue-500"
              />
              <label htmlFor="timing-offset-number">Offset (seconds)
                <input id="timing-offset-number" type="number" min={MIN_TIMING_OFFSET} max={MAX_TIMING_OFFSET} step={TIMING_OFFSET_STEP} value={offsetDraft}
                  aria-invalid={!offsetValid} aria-describedby="offset-help"
                  onChange={(event) => {
                    const value = event.target.value
                    setOffsetDraft(value)
                    if (isValidOffsetEntry(value)) onTimingOffsetChange(Number(value))
                  }}
                  onBlur={() => { if (!offsetValid) setOffsetDraft(timingOffset.toFixed(2)) }} />
              </label>
              <button
                type="button"
                onClick={() => { setOffsetDraft('0.00'); onTimingOffsetChange(0) }}
                className="text-xs font-semibold text-blue-300 hover:text-blue-200"
              >
                Reset offset
              </button>
              <p id="offset-help" className="helper">Positive delays lyrics; negative shows them earlier. Range: −5 to +5 seconds, in 0.05-second steps.</p>
            </div>
          )}
          {onRomanize && onRomanizationProviderChange && (
            <span className="helper engine-details">Engine: {romanizationOptions.find((option) => option.id === romanizationProviderId)?.displayName} · {romanizationOptions.find((option) => option.id === romanizationProviderId)?.version ?? 'Version unspecified'}</span>
          )}
        </div>
        <details className="help-disclosure"><summary>Reading and timing help</summary>
          <p className="helper">Readable uses verified boundaries where available; uncertain readings stay unchanged. Local edits remain verbatim in Readable. Raw provider output shows the retained provider reading when available; otherwise the local edit remains shown.</p>
          <p className="helper">Follow browser timing links these lyrics to the detected media. It does not load or search for lyrics.</p>
          <p className="helper">Browser timing details: {view?.status ?? 'Manual timing'}. Connection: {browserStatus?.status ?? 'Browser source not selected'}. {view?.notice}</p>
        </details>
      </details>
      {romanizationError && (
        <p id="romanization-error" role="alert" className="mt-4 text-sm text-red-200">
          {romanizationError}
        </p>
      )}
      <div className="lyric-rows">
        {lines.map((line) => {
          const isActive = line.id === activeLineId
          const raw = providerRomanizedLines[line.id] ?? (editedLines[line.id] ? undefined : romanizedLines[line.id])
          const reading = readingDisplay === 'raw' ? raw ?? romanizedLines[line.id] : editedLines[line.id] ? romanizedLines[line.id] : displayRomanization(raw, readableLines[line.id])
          return (
            <div key={line.id} ref={element => { if (element) lineFollow.rows.current.set(line.id, element); else lineFollow.rows.current.delete(line.id) }}>
              <p
                className={`lyric-line ${
                isActive
                  ? 'bg-blue-600/30 font-semibold text-blue-100 ring-1 ring-blue-400/60'
                  : 'text-slate-400'
                }`}
                aria-current={isActive ? 'true' : undefined}
                data-active={isActive}
              >
                {line.text}
              </p>
              {romanizedLines[line.id] && (
                <div className="px-4 pb-2">
                  {editingLineId === line.id ? (
                    <div className="space-y-2">
                      <input
                        aria-label={`Edit reading for ${line.text}`}
                        value={draftReading}
                        onChange={(event) => setDraftReading(event.target.value)}
                        className="w-full rounded-lg border border-blue-500/70 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:ring-2 focus:ring-blue-300"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            void onReadingOverrideChange?.(line.id, draftReading)
                            setEditingLineId(undefined)
                          }}
                          className="rounded-lg bg-blue-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-400"
                        >
                          Save reading
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onReadingOverrideChange?.(line.id, '')
                            setEditingLineId(undefined)
                          }}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-blue-500"
                        >
                          Clear edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLineId(undefined)}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="active-reading text-sm italic text-blue-300/80 sm:text-base">{reading}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        {editedLines[line.id] && <span>{readingDisplay === 'raw' ? raw === undefined ? 'Local edit · raw provider output unavailable' : 'Raw provider output · local edit retained' : 'Edited locally'}</span>}
                        {cachedLines[line.id] && !editedLines[line.id] && <span>Cached locally</span>}
                        {onReadingOverrideChange && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLineId(line.id)
                              setDraftReading(romanizedLines[line.id])
                            }}
                            className="text-blue-300 hover:text-blue-200"
                          >
                            Edit reading
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {!lines.length && <div className="empty-lyrics">
        <h3>No lyrics yet</h3>
        <p>Paste timed lyrics, open a local LRC file, or search LRCLIB.</p>
        {onOpenSources && <button type="button" className="primary" onClick={onOpenSources}>Load lyrics</button>}
      </div>}

    </section>
  )
}
