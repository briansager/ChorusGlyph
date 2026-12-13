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
import morningLightCover from '../../assets/images/album_cover_morning_light_1797170796173.jpg'
import tokyoDawnCover from '../../assets/images/album_cover_tokyo_dawn_1797170798396.jpg'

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

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

function pickArtwork(document: LyricsDocument | undefined, lines: LyricLine[]): string {
  const lang = document?.language?.toLowerCase()
  if (lang && ['ja', 'ko', 'zh', 'th'].includes(lang)) return tokyoDawnCover
  const sampleText = `${document?.title ?? ''} ${lines[0]?.text ?? ''}`
  if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0e00-\u0e7f]/.test(sampleText)) return tokyoDawnCover
  return morningLightCover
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
  const [coverFailed, setCoverFailed] = useState(false)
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
  if (document) playbackClock?.documentChanged(document)
  const view = playbackClock?.getView()
  const external = Boolean(view && view.status !== 'Manual timing')
  useEffect(() => {
    if (!playbackClock || !view?.following) return
    let frame: number
    const update = () => { redrawClock(value => value + 1); frame = requestAnimationFrame(update) }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [playbackClock, view?.following])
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

  const maxLineTime = timed && lines.length > 0
    ? Math.max(...lines.map(l => Number.isFinite(l.endTime ?? l.startTime) ? (l.endTime ?? l.startTime + 4.5) : 0))
    : 0
  const mediaDuration = external && browserStatus?.media?.duration && Number.isFinite(browserStatus.media.duration)
    ? browserStatus.media.duration
    : 0
  const trackDuration = Math.max(mediaDuration, document?.duration ?? 0, maxLineTime, 18)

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

  const seekTo = (seconds: number) => {
    if (external || !timed) return
    timerRef.current?.seek(seconds)
    setCurrentTime(seconds)
  }

  const sourceLabel = ({
    sample: 'Sample',
    'paste-text': 'Pasted text',
    'lrc-file': 'Local LRC',
    lrclib: 'LRCLIB',
  } as Record<string, string>)[document?.sourceId ?? 'sample'] ?? document?.sourceId ?? 'Sample'

  const coverSrc = pickArtwork(document, lines)
  const hasAnyReadings = Object.values(romanizedLines).some(reading => typeof reading === 'string' && reading.trim())

  return (
    <section tabIndex={-1} id="active-lyrics" className="lyrics-stage" aria-label="Synchronized lyrics">
      <h2 className="sr-only">Active lyrics</h2>

      {/* Now Playing Header */}
      <div className="stage-header">
        <div className="track-identity">
          <div className="album-art-frame" aria-hidden="true">
            {!coverFailed ? (
              <img
                src={coverSrc}
                alt=""
                referrerPolicy="no-referrer"
                className="album-art-img"
                onError={() => setCoverFailed(true)}
              />
            ) : (
              <Icon name="currentSong" />
            )}
          </div>
          <div className="track-meta">
            <p className="track-title active-title">{document?.title || 'Untitled track'}</p>
            <p hidden={!lines.length} className="track-subtitle">
              {document?.artist && <span>{document.artist}</span>}
              {document?.artist && <span className="meta-sep" aria-hidden="true">·</span>}
              <span className="lyric-source">Source: {sourceLabel}</span>
              {connectionLabel && !browserStatus && connectionLabel !== 'Not connected' && (
                <>
                  <span className="meta-sep" aria-hidden="true">·</span>
                  <span>{connectionLabel}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Inline Romanization Controls */}
        {onRomanize && (
          <div hidden={!lines.length} className="romanize-bar" role="group" aria-label="Generate readings">
            {onRomanizationProviderChange && (
              <select
                aria-label="Reading language"
                value={romanizationProviderId}
                onChange={(event) => onRomanizationProviderChange(event.target.value)}
                className="lang-select"
              >
                {romanizationOptions.map((option) => (
                  <option key={option.id} value={option.id}>{languageProviderLabel(option.id, option.displayName)}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onRomanize}
              disabled={isRomanizing || !lines.length}
              aria-busy={isRomanizing}
              aria-describedby={romanizationError ? 'romanization-error' : undefined}
              className="btn-accent"
            >
              {isRomanizing ? 'Romanizing…' : romanizationError ? 'Retry romanization' : 'Romanize'}
            </button>
            {hasAnyReadings && <span className="sr-only" role="status">Readings available</span>}
          </div>
        )}
      </div>

      {romanizationError && (
        <p id="romanization-error" role="alert" className="status-error-text px-7 pt-3">
          <Icon name="error" /> {romanizationError}
        </p>
      )}

      {/* Hero Lyrics Stream */}
      {lines.length > 0 ? (
        <div ref={lineFollow.container} className="lyric-rows">
          {lines.map((line) => {
            const isActive = line.id === activeLineId
            const raw = providerRomanizedLines[line.id] ?? (editedLines[line.id] ? undefined : romanizedLines[line.id])
            const reading = readingDisplay === 'raw' ? raw ?? romanizedLines[line.id] : editedLines[line.id] ? romanizedLines[line.id] : displayRomanization(raw, readableLines[line.id])
            const canClickSeek = timed && !external && editingLineId !== line.id && Number.isFinite(line.startTime)

            return (
              <div
                key={line.id}
                ref={element => { if (element) lineFollow.rows.current.set(line.id, element); else lineFollow.rows.current.delete(line.id) }}
                className="lyric-row-item"
                data-active-row={isActive}
                data-clickable={canClickSeek}
                onClick={() => { if (canClickSeek) seekTo(line.startTime) }}
              >
                <p
                  className="lyric-line"
                  aria-current={isActive ? 'true' : undefined}
                  data-active={isActive}
                >
                  {line.text}
                </p>
                {romanizedLines[line.id] && (
                  <div className="reading-block" onClick={(event) => event.stopPropagation()}>
                    {editingLineId === line.id ? (
                      <div className="mt-2 space-y-2 max-w-xl">
                        <input
                          aria-label={`Edit reading for ${line.text}`}
                          value={draftReading}
                          onChange={(event) => setDraftReading(event.target.value)}
                          className="field-input"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void onReadingOverrideChange?.(line.id, draftReading)
                              setEditingLineId(undefined)
                            }}
                            className="btn-accent"
                          >
                            Save reading
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void onReadingOverrideChange?.(line.id, '')
                              setEditingLineId(undefined)
                            }}
                            className="btn-ghost"
                          >
                            Clear edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLineId(undefined)}
                            className="btn-subtle"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="active-reading">{reading}</p>
                        <div className="reading-meta-row">
                          {editedLines[line.id] && (
                            <span>
                              {readingDisplay === 'raw'
                                ? raw === undefined
                                  ? 'Local edit · raw provider output unavailable'
                                  : 'Raw provider output · local edit retained'
                                : 'Edited locally'}
                            </span>
                          )}
                          {cachedLines[line.id] && !editedLines[line.id] && <span>Cached</span>}
                          {onReadingOverrideChange && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLineId(line.id)
                                setDraftReading(romanizedLines[line.id])
                              }}
                              className="reading-edit-trigger"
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
      ) : (
        <div className="empty-lyrics">
          <Icon name="lyrics" />
          <h3>No lyrics yet</h3>
          <p>Paste timed lyrics, open a local LRC file, or search LRCLIB.</p>
          {onOpenSources && (
            <button type="button" className="btn-accent mt-2" onClick={onOpenSources}>
              Load lyrics
            </button>
          )}
        </div>
      )}

      {/* Spotify / YouTube Music Player Dock */}
      <div hidden={!lines.length} className="player-dock">
        {/* Progress Bar */}
        <div className="scrubber-row">
          <span className="time-readout-group">
            {displayTime !== undefined && (
              <span className="time-clock" aria-hidden="true">{formatClock(displayTime)}</span>
            )}
            <output
              className="time-readout"
              aria-label="Current timer position"
              aria-live="off"
              role="timer"
            >
              {displayTime === undefined ? '—' : `${displayTime.toFixed(2)}s`}
            </output>
          </span>
          <div
            className="progress-track"
            data-disabled={external || !timed}
            onClick={(event) => {
              if (external || !timed) return
              const rect = event.currentTarget.getBoundingClientRect()
              if (rect.width <= 0) return
              const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
              seekTo(Number((ratio * trackDuration).toFixed(2)))
            }}
          >
            <div className="progress-rail">
              <div
                className="progress-fill"
                style={{ width: `${Math.min(100, Math.max(0, ((displayTime ?? 0) / trackDuration) * 100))}%` }}
              />
              <div
                className="progress-knob"
                style={{ left: `${Math.min(100, Math.max(0, ((displayTime ?? 0) / trackDuration) * 100))}%` }}
              />
            </div>
          </div>
          <span className="time-readout time-readout-end" aria-hidden="true">
            {timed ? formatClock(trackDuration) : '—'}
          </span>
        </div>

        {/* Transport Bar */}
        <div className="transport-row">
          <div className="transport-left" ref={lineFollow.controls}>
            <label className="line-follow-toggle">
              <input
                type="checkbox"
                checked={lineFollow.enabled}
                disabled={!timed}
                aria-describedby="line-follow-help"
                onChange={event => lineFollow.toggle(event.target.checked)}
              />
              <span>Follow active line</span>
            </label>
            <span id="line-follow-help" className={timed ? 'sr-only' : 'text-xs text-zinc-500'}>
              {!timed ? 'Unavailable for untimed lyrics.' : 'Auto-scrolls with active line.'}
            </span>
            {lineFollow.paused && (
              <div className="flex items-center gap-2 text-xs text-amber-300">
                <span role="status">{lineFollow.paused}</span>
                <button type="button" className="btn-subtle" onClick={lineFollow.resume}>
                  Resume following
                </button>
              </div>
            )}
          </div>

          <div className="transport-center">
            <button
              type="button"
              onClick={reset}
              disabled={external || !timed}
              aria-label="Restart preview"
              title="Restart"
              className="icon-circle-btn"
            >
              <Icon name="retry" />
            </button>
            <button
              type="button"
              onClick={togglePlayback}
              disabled={external || !timed}
              aria-label={playing ? 'Pause lyric preview' : 'Start lyric preview'}
              title={playing ? 'Pause' : 'Play'}
              className="play-circle-btn"
            >
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
          </div>

          <div className="transport-right">
            <select
              aria-label="Active lyrics reading display"
              value={readingDisplay}
              onChange={event => setReadingDisplay(event.target.value)}
              className="lang-select"
            >
              <option value="readable">Readable</option>
              <option value="raw">Raw provider output</option>
            </select>
          </div>
        </div>

        {/* Compact Sync Status Strip */}
        <div className="sync-strip" aria-label="Lyric synchronization">
          <div className="timing-state">
            <p ref={timingStatus} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true">
              {timing.label}
            </p>
            {associatedTitle && (
              <>
                <span className="meta-sep" aria-hidden="true">·</span>
                <span className="text-zinc-400">Associated YouTube: {associatedTitle}</span>
              </>
            )}
            {detectedTitle && (
              <>
                <span className="meta-sep" aria-hidden="true">·</span>
                <span className="text-zinc-400">Detected YouTube: {detectedTitle}</span>
              </>
            )}
            {timing.help && <span id="browser-timing-help" className="text-zinc-500">{timing.help}</span>}
            {view?.notice && <span className="text-zinc-500">{view.notice}</span>}
          </div>
          <div className="timing-actions">
            {!view?.following && (
              <button
                ref={followButton}
                type="button"
                className="btn-subtle"
                disabled={!timing.canFollow || !onFollowBrowserTiming}
                aria-describedby="browser-timing-help"
                onClick={() => {
                  if (followButton.current === globalThis.document.activeElement) timingFocus.current = 'manual'
                  onFollowBrowserTiming?.()
                }}
              >
                Follow browser timing
              </button>
            )}
            {external && (
              <button
                ref={manualButton}
                type="button"
                className="btn-ghost"
                disabled={!onManualTiming}
                onClick={() => {
                  if (manualButton.current === globalThis.document.activeElement) timingFocus.current = 'follow'
                  onManualTiming?.()
                }}
              >
                Use manual timing
              </button>
            )}
            {!view?.following && !timing.canFollow && (
              timing.recovery === 'connect' && onReconnectBrowser ? (
                <button type="button" className="btn-ghost" onClick={onReconnectBrowser}>
                  Connect browser
                </button>
              ) : timing.recovery && onBrowserConnection ? (
                <button type="button" className="btn-subtle" onClick={onBrowserConnection}>
                  Browser connection
                </button>
              ) : null
            )}
          </div>
        </div>

        {/* Collapsible Timing & Offset Settings */}
        <details className="reading-settings">
          <summary>
            <Icon name="settings" />
            <span>Timing &amp; reading settings</span>
            {timingOffset !== 0 && (
              <span className="font-mono-tabular text-xs text-emerald-400">
                ({timingOffset > 0 ? '+' : ''}{timingOffset.toFixed(2)}s)
              </span>
            )}
          </summary>
          <div className="settings-panel">
            {onTimingOffsetChange && (
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="timing-offset" className="w-full text-sm text-zinc-300">
                  Timing offset: <span className="font-mono-tabular text-emerald-400">{timingOffset >= 0 ? '+' : ''}{timingOffset.toFixed(2)}s</span>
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
                  className="offset-slider min-w-36"
                />
                <label htmlFor="timing-offset-number" className="flex items-center gap-2 text-xs text-zinc-400">
                  <span>Offset (seconds)</span>
                  <input
                    id="timing-offset-number"
                    type="number"
                    min={MIN_TIMING_OFFSET}
                    max={MAX_TIMING_OFFSET}
                    step={TIMING_OFFSET_STEP}
                    value={offsetDraft}
                    aria-invalid={!offsetValid}
                    aria-describedby="offset-help"
                    onChange={(event) => {
                      const value = event.target.value
                      setOffsetDraft(value)
                      if (isValidOffsetEntry(value)) onTimingOffsetChange(Number(value))
                    }}
                    onBlur={() => { if (!offsetValid) setOffsetDraft(timingOffset.toFixed(2)) }}
                    className="field-input !mt-0 !w-24 !min-h-9 !py-1.5 font-mono-tabular"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => { setOffsetDraft('0.00'); onTimingOffsetChange(0) }}
                  className="btn-subtle"
                >
                  Reset offset
                </button>
                <p id="offset-help" className="helper-text !mt-0 w-full">
                  + delays lyrics · − shows them earlier
                </p>
              </div>
            )}
            {onRomanize && onRomanizationProviderChange && (
              <p className="helper-text !mt-0">
                Engine: {romanizationOptions.find((option) => option.id === romanizationProviderId)?.displayName} · {romanizationOptions.find((option) => option.id === romanizationProviderId)?.version ?? 'Default'}
              </p>
            )}
          </div>
        </details>
      </div>
    </section>
  )
}
