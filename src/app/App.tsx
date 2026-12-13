import { announceWorkspaceNavigation, revealContent } from '../shared/ui/workspace-navigation'
import { prepareReadableText } from '../domain/romanization/romanization-display'
import { BrowserPlaybackClock } from '../domain/now-playing/playback-clock'
import { BrowserExtensionSource, type BrowserExtensionStatus } from '../domain/now-playing/browser-extension-source'
import { BrowserExtensionPanel, extensionStatusLabels } from '../features/now-playing/BrowserExtensionPanel'
import { browserMediaIdentity, createBrowserExtensionCandidate } from '../domain/lyrics-candidates/browser-extension-candidate'
import { TimedGlyph } from '../shared/ui/TimedGlyph'
import { Icon } from '../shared/ui/Icon'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { LyricsDocument } from '../domain/lyrics/lyrics-types'
import { loadTimingOffset, saveTimingOffset } from '../domain/now-playing/timing-offset'
import { IndexedDbRomanizationCache } from '../domain/romanization/indexeddb-romanization-cache'
import { IndexedDbReadingOverrideStore } from '../domain/romanization/indexeddb-reading-override-store'
import { createRomanizationCacheKey } from '../domain/romanization/romanization-cache-key'
import { createReadingOverrideKey } from '../domain/romanization/reading-override-key'
import { createRomanizerRegistry } from '../domain/romanization/romanizer-registry'
import { LyricsSourcePanel } from '../features/lyrics-source/LyricsSourcePanel'
import { ProviderComparison } from '../features/provider-comparison/ProviderComparison'
import { SyncedLyrics } from '../features/synced-lyrics/SyncedLyrics'
import { WindowsCompanionPanel } from '../features/now-playing/WindowsCompanionPanel'
import { WindowsCompanionSource } from '../domain/now-playing/windows-companion-source'
import { getDemoNowPlayingStatus } from '../domain/now-playing/mock-now-playing-fixtures'
import type { CompanionStatus } from '../domain/now-playing/windows-companion-types'
import { createCandidateFromCompanionMedia } from '../domain/lyrics-candidates/companion-candidate'
import { LyricSuggestions } from '../features/lyric-suggestions/LyricSuggestions'
import { initialLyricSuggestionState, lyricSuggestionReducer } from '../features/lyric-suggestions/lyric-suggestion-state'
import { sampleLyricsDocument } from '../features/synced-lyrics/lyric-fixtures'

const romanizerRegistry = createRomanizerRegistry({
  azureWorkerUrl: import.meta.env.VITE_TRANSLITERATION_PROXY_URL,
  azureProfile: {
    language: 'th',
    fromScript: 'Thai',
    toScript: 'Latn',
    displayName: 'Thai',
  },
})
const romanizationCache = new IndexedDbRomanizationCache()
const readingOverrideStore = new IndexedDbReadingOverrideStore()
const romanizationOptions = romanizerRegistry.manualProviders.map(({ id, displayName, version }) => ({ id, displayName, version }))
const windowsCompanionSource = new WindowsCompanionSource()

export function App() {
  const [lyricsDocument, setLyricsDocument] = useState<LyricsDocument>(sampleLyricsDocument)
  const [romanizedLines, setRomanizedLines] = useState<Record<string, string>>({})
  const [readableLines, setReadableLines] = useState<Record<string, string>>({})
  const [providerRomanizedLines, setProviderRomanizedLines] = useState<Record<string, string>>({})
  const [editedLines, setEditedLines] = useState<Record<string, boolean>>({})
  const [cachedLines, setCachedLines] = useState<Record<string, boolean>>({})
  const [isRomanizing, setIsRomanizing] = useState(false)
  const [romanizationError, setRomanizationError] = useState<string>()
  const [romanizationProviderId, setRomanizationProviderId] = useState('japanese-kuroshiro')
  const [timingOffset, setTimingOffset] = useState(loadTimingOffset)
  const [companionStatus, setCompanionStatus] = useState<CompanionStatus>(() => windowsCompanionSource.getStatus())
  const [suggestionState, dispatchSuggestion] = useReducer(lyricSuggestionReducer, initialLyricSuggestionState)
  const [playbackClock] = useState(() => new BrowserPlaybackClock())
  const [, updatePlaybackBinding] = useState(0)
  const [extensionSource] = useState(() => new BrowserExtensionSource())
  const [extensionSelected, setExtensionSelected] = useState(false)
  const [extensionStatus, setExtensionStatus] = useState<BrowserExtensionStatus>(() => extensionSource.getStatus())
  const [sourceOpen, setSourceOpen] = useState(false)
  const [connectionOpen, setConnectionOpen] = useState(false)
  const [comparisonOpen, setComparisonOpen] = useState(false)
  const [sourceAttention, setSourceAttention] = useState<string>()
  const revealLoadedLyrics = useRef(false)

  useEffect(() => {
    if (!revealLoadedLyrics.current) return
    revealLoadedLyrics.current = false
    announceWorkspaceNavigation()
    revealContent(document.getElementById('active-lyrics'))
  }, [lyricsDocument])

  const sourceTools = useRef<HTMLDetailsElement>(null)
  const connectionTools = useRef<HTMLDetailsElement>(null)
  const comparisonTools = useRef<HTMLDetailsElement>(null)

  const openTool = (tool: HTMLDetailsElement | null) => {
    if (!tool) return
    announceWorkspaceNavigation()
    tool.open = true
    if (tool === sourceTools.current) setSourceOpen(true)
    if (tool === connectionTools.current) setConnectionOpen(true)
    if (tool === comparisonTools.current) setComparisonOpen(true)
    revealContent(tool.querySelector('summary'))
  }

  const connectionLabel = extensionSelected
    ? extensionStatusLabels[extensionStatus.status]
    : companionStatus.media?.sourceApplication === 'ChorusGlyph Demo Mode'
      ? 'Demo'
      : companionStatus.status === 'connecting'
        ? 'Connecting…'
        : ['connected-playing', 'connected-paused', 'no-media'].includes(companionStatus.status)
          ? 'Windows connected'
          : ['invalid-token', 'malformed', 'media-access-unavailable'].includes(companionStatus.status)
            ? 'Connection failed'
            : 'Not connected'

  const extensionSelectedRef = useRef(false)
  const lastBrowserIdentity = useRef<string | undefined>(undefined)
  const lastCompanionIdentity = useRef<string | undefined>(undefined)

  const updateTimingOffset = (nextOffset: number) => {
    setTimingOffset(nextOffset)
    saveTimingOffset(nextOffset)
  }

  const handleCompanionStatus = useCallback((status: CompanionStatus) => {
    setCompanionStatus(status)
    if (extensionSelectedRef.current) return
    if (status.status === 'disabled' || status.status === 'no-media') {
      lastCompanionIdentity.current = undefined
      dispatchSuggestion({ type: 'suggest', candidates: [] })
      return
    }
    if (!status.media) return
    const result = createCandidateFromCompanionMedia(status.media)
    if (result.identity === lastCompanionIdentity.current) return
    if (!result.identity) return
    lastCompanionIdentity.current = result.identity
    if (result.candidate) dispatchSuggestion({ type: 'suggest', candidates: [result.candidate] })
    else if (result.reason === 'missing-title') dispatchSuggestion({ type: 'error', message: 'Detected track has no usable title.' })
  }, [])

  useEffect(() => {
    const unsubscribe = extensionSource.subscribeStatus((status) => {
      setExtensionStatus(status)
      if (!extensionSelectedRef.current) return
      playbackClock.observe(status)
      if (status.status !== 'song-detected' || !status.media) {
        lastBrowserIdentity.current = undefined
        dispatchSuggestion({ type: 'suggest', candidates: [] })
        return
      }
      const identity = browserMediaIdentity(status.media)
      if (identity === lastBrowserIdentity.current) return
      lastBrowserIdentity.current = identity
      dispatchSuggestion({ type: 'suggest', candidates: [createBrowserExtensionCandidate(status.media)] })
    })
    return () => { unsubscribe(); extensionSource.stop() }
  }, [extensionSource, playbackClock])

  const chooseExtension = () => {
    playbackClock.stop()
    extensionSelectedRef.current = true
    setExtensionSelected(true)
    windowsCompanionSource.disconnect()
    dispatchSuggestion({ type: 'suggest', candidates: [] })
    extensionSource.start()
  }

  const chooseExistingSource = () => {
    playbackClock.stop()
    extensionSelectedRef.current = false
    setExtensionSelected(false)
    extensionSource.stop()
    lastBrowserIdentity.current = undefined
  }

  const restoreReadingOverrides = async (document: LyricsDocument, providerId: string) => {
    const restoredReadings: Record<string, string> = {}
    const restoredEditedLines: Record<string, boolean> = {}

    for (const line of document.lines) {
      const key = createReadingOverrideKey({
        sourceId: document.sourceId,
        lineId: line.id,
        providerId,
        originalText: line.text,
      })
      const override = await readingOverrideStore.get(key)
      if (override?.originalText === line.text && override.readingText.trim()) {
        restoredReadings[line.id] = override.readingText
        restoredEditedLines[line.id] = true
      }
    }

    setRomanizedLines(restoredReadings)
    setEditedLines(restoredEditedLines)
  }

  useEffect(() => {
    void restoreReadingOverrides(sampleLyricsDocument, romanizationProviderId)
  }, [])

  const romanizeSelectedLanguage = async () => {
    setRomanizationError(undefined)
    setIsRomanizing(true)

    try {
      const nextReadings = { ...romanizedLines }
      const nextProviderReadings = { ...providerRomanizedLines }
      const nextReadableLines = { ...readableLines }
      const nextCachedLines = { ...cachedLines }
      let convertedCount = 0
      const romanizer = romanizerRegistry.get(romanizationProviderId)
      if (!romanizer) throw new Error('The selected romanization provider is unavailable.')

      for (const line of lyricsDocument.lines) {
        const supported = romanizer.supports({ text: line.text })
        if (!line.text.trim() || nextProviderReadings[line.id] || !supported) continue
        const providerVersion = romanizer.version ?? '1.0.0'
        const cacheKey = createRomanizationCacheKey({
          sourceId: lyricsDocument.sourceId,
          title: lyricsDocument.title,
          artist: lyricsDocument.artist,
          duration: lyricsDocument.duration,
          originalText: line.text,
          providerId: romanizer.id,
          providerVersion,
        })
        let cachedEntry
        try {
          cachedEntry = await romanizationCache.get(cacheKey)
        } catch {
          cachedEntry = undefined
        }

        if (cachedEntry?.originalText === line.text) {
          const readable = await prepareReadableText(romanizer, { text: line.text }, cachedEntry.romanizedText, cachedEntry.readableText)
          if (readable !== undefined) nextReadableLines[line.id] = readable
          nextProviderReadings[line.id] = cachedEntry.romanizedText
          if (!editedLines[line.id]) nextReadings[line.id] = cachedEntry.romanizedText
          nextCachedLines[line.id] = true
          convertedCount += 1
          continue
        }

        const result = await romanizer.romanize({ text: line.text })
        if (result.status === 'complete') {
          if (result.readableText !== undefined) nextReadableLines[line.id] = result.readableText
          nextProviderReadings[line.id] = result.romanizedText
          if (!editedLines[line.id]) nextReadings[line.id] = result.romanizedText
          delete nextCachedLines[line.id]
          const now = Date.now()
          try {
            await romanizationCache.set(cacheKey, {
              cacheKey,
              sourceId: lyricsDocument.sourceId,
              title: lyricsDocument.title,
              artist: lyricsDocument.artist,
              duration: lyricsDocument.duration,
              providerId: romanizer.id,
              providerVersion,
              originalText: line.text,
              romanizedText: result.romanizedText,
              ...(result.readableText === undefined ? {} : { readableText: result.readableText }),
              createdAt: now,
              updatedAt: now,
            })
          } catch {
            // Local storage is optional.
          }
          convertedCount += 1
        }
      }

      setRomanizedLines(nextReadings)
      setProviderRomanizedLines(nextProviderReadings)
      setReadableLines(nextReadableLines)
      setCachedLines(nextCachedLines)
      if (convertedCount === 0 && Object.keys(nextReadings).length === 0) {
        setRomanizationError('No lines match the selected language.')
      }
    } catch (error) {
      setRomanizationError(error instanceof Error ? error.message : 'Romanization failed.')
    } finally {
      setIsRomanizing(false)
    }
  }

  const updateReadingOverride = async (lineId: string, readingText: string) => {
    const line = lyricsDocument.lines.find((candidate) => candidate.id === lineId)
    if (!line) return

    const key = createReadingOverrideKey({
      sourceId: lyricsDocument.sourceId,
      lineId,
      providerId: romanizationProviderId,
      originalText: line.text,
    })

    if (!readingText.trim()) {
      await readingOverrideStore.delete(key)
      setEditedLines((current) => {
        const next = { ...current }
        delete next[lineId]
        return next
      })
      setRomanizedLines((current) => {
        const next = { ...current }
        if (providerRomanizedLines[lineId]) next[lineId] = providerRomanizedLines[lineId]
        else delete next[lineId]
        return next
      })
      return
    }

    await readingOverrideStore.set(key, {
      key,
      sourceId: lyricsDocument.sourceId,
      lineId,
      providerId: romanizationProviderId,
      originalText: line.text,
      readingText,
      updatedAt: Date.now(),
    })
    setEditedLines((current) => ({ ...current, [lineId]: true }))
    setRomanizedLines((current) => ({ ...current, [lineId]: readingText }))
  }

  const handleLoadedDocument = (document: LyricsDocument, reveal = true, preferredProviderId?: string) => {
    const nextProviderId = preferredProviderId ?? romanizationProviderId
    if (preferredProviderId) setRomanizationProviderId(preferredProviderId)
    revealLoadedLyrics.current = reveal
    playbackClock.documentChanged(document)
    setLyricsDocument(document)
    setRomanizedLines({})
    setProviderRomanizedLines({})
    setReadableLines({})
    setEditedLines({})
    setCachedLines({})
    setRomanizationError(undefined)
    void restoreReadingOverrides(document, nextProviderId)
  }

  const openSearchFocus = () => {
    openTool(sourceTools.current)
    requestAnimationFrame(() => {
      sourceTools.current?.querySelector<HTMLInputElement>('input[aria-label="LRCLIB track title"]')?.focus()
    })
  }

  return (
    <main className="app-shell">
      <a className="skip-link" href="#active-lyrics">Skip to lyrics</a>

      {/* 3-Zone Top Bar */}
      <header className="app-topbar">
        <a className="brand-link" href="#workspace">
          <TimedGlyph />
          <span>ChorusGlyph</span>
        </a>

        <nav className="topbar-nav" aria-label="Page sections">
          <button
            type="button"
            className="topbar-nav-btn"
            data-active={sourceOpen}
            onClick={() => openTool(sourceTools.current)}
          >
            Load lyrics
          </button>
          <button
            type="button"
            className="topbar-nav-btn"
            data-active={connectionOpen}
            onClick={() => openTool(connectionTools.current)}
          >
            Tools
          </button>
          <button
            type="button"
            className="topbar-nav-btn"
            data-active={comparisonOpen}
            onClick={() => openTool(comparisonTools.current)}
          >
            Compare readings
          </button>
        </nav>

        <button type="button" className="topbar-cta" onClick={openSearchFocus}>
          <Icon name="search" />
          <span>Find songs</span>
        </button>
      </header>

      <div id="workspace"><h1 className="sr-only">Lyric workspace</h1></div>

      {sourceAttention && !sourceOpen && (
        <div className="workspace-notice" role="status">
          <p className="m-0">{sourceAttention}</p>
          <button type="button" className="btn-ghost" onClick={() => openTool(sourceTools.current)}>
            Review lyrics
          </button>
        </div>
      )}

      <div className="workspace-grid">
        {/* Primary Lyrics Stage */}
        <div className="workspace-primary">
          <SyncedLyrics
            onOpenSources={() => openTool(sourceTools.current)}
            connectionLabel={connectionLabel}
            document={lyricsDocument}
            playbackClock={extensionSelected ? playbackClock : undefined}
            browserStatus={extensionSelected ? extensionStatus : undefined}
            onBrowserConnection={() => openTool(connectionTools.current)}
            onReconnectBrowser={extensionSelected ? () => extensionSource.connect() : undefined}
            onFollowBrowserTiming={() => { playbackClock.bind(lyricsDocument, extensionStatus); extensionSource.refresh(); updatePlaybackBinding(value => value + 1) }}
            onManualTiming={() => { playbackClock.stop(); updatePlaybackBinding(value => value + 1) }}
            lines={lyricsDocument.lines}
            romanizedLines={romanizedLines}
            providerRomanizedLines={providerRomanizedLines}
            readableLines={readableLines}
            editedLines={editedLines}
            cachedLines={cachedLines}
            isRomanizing={isRomanizing}
            romanizationError={romanizationError}
            onRomanize={romanizeSelectedLanguage}
            romanizationProviderId={romanizationProviderId}
            romanizationOptions={romanizationOptions}
            onRomanizationProviderChange={(providerId) => {
              setRomanizationProviderId(providerId)
              setRomanizedLines({})
              setProviderRomanizedLines({})
              setReadableLines({})
              setEditedLines({})
              setCachedLines({})
              setRomanizationError(undefined)
              void restoreReadingOverrides(lyricsDocument, providerId)
            }}
            onReadingOverrideChange={updateReadingOverride}
            timingOffset={timingOffset}
            onTimingOffsetChange={updateTimingOffset}
          />
        </div>

        {/* Sleek Side Panel */}
        <aside className="workspace-tools" aria-label="Secondary tools">
          <details
            ref={sourceTools}
            onToggle={event => setSourceOpen(event.currentTarget.open)}
            onClickCapture={() => announceWorkspaceNavigation()}
            className="tool-disclosure"
            id="lyric-source-tools"
          >
            <summary>
              <span className="tool-summary-left">
                <Icon name="search" />
                <span>Lyric sources</span>
              </span>
              <span className="tool-chevron" aria-hidden="true"><Icon name="chevron" /></span>
            </summary>
            <div className="tool-body">
              <LyricsSourcePanel
                onAttentionChange={setSourceAttention}
                activeDocument={lyricsDocument}
                searchPrefill={suggestionState.preparedSearch}
                candidateSearchActive={Boolean(suggestionState.preparedSearch)}
                onCandidateSearchCancel={() => dispatchSuggestion({ type: 'cancel-import-search' })}
                onLoaded={handleLoadedDocument}
              />
            </div>
          </details>

          <details
            ref={connectionTools}
            onToggle={event => setConnectionOpen(event.currentTarget.open)}
            onClickCapture={() => announceWorkspaceNavigation()}
            className="tool-disclosure"
            id="connection-tools"
          >
            <summary>
              <span className="tool-summary-left">
                <Icon name="companion" />
                <span>Song connection</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="tool-summary-meta">{connectionLabel}</span>
                <span className="tool-chevron" aria-hidden="true"><Icon name="chevron" /></span>
              </span>
            </summary>
            <div className="tool-body space-y-4">
              <WindowsCompanionPanel
                source={windowsCompanionSource}
                onExistingSourceSelect={chooseExistingSource}
                browserExtension={{
                  selected: extensionSelected,
                  onSelect: chooseExtension,
                  panel: <BrowserExtensionPanel source={extensionSource} status={extensionStatus} />,
                }}
                onStatusChange={handleCompanionStatus}
                onUseDemoNowPlayingData={import.meta.env.DEV ? getDemoNowPlayingStatus : undefined}
              />
              {(extensionSelected || suggestionState.candidates.length > 0 || suggestionState.status === 'dismissed' || suggestionState.status === 'error' || companionStatus.status !== 'disabled') && (
                <LyricSuggestions
                  state={suggestionState}
                  companionStatus={companionStatus}
                  emptyMessage={extensionSelected ? 'Open a YouTube watch page to detect what is playing.' : undefined}
                  onSelect={(candidateId) => dispatchSuggestion({ type: 'select', candidateId })}
                  onEdit={(candidateId, fields) => dispatchSuggestion({ type: 'edit', candidateId, fields })}
                  onDismiss={() => dispatchSuggestion({ type: 'dismiss' })}
                  onImportSearch={(candidateId) => {
                    openTool(sourceTools.current)
                    dispatchSuggestion({ type: 'request-import-search', candidateId })
                  }}
                />
              )}
            </div>
          </details>

          <details
            ref={comparisonTools}
            onToggle={event => setComparisonOpen(event.currentTarget.open)}
            onClickCapture={() => announceWorkspaceNavigation()}
            className="tool-disclosure"
            id="comparison-tools"
          >
            <summary>
              <span className="tool-summary-left">
                <Icon name="compare" />
                <span>Provider comparison</span>
              </span>
              <span className="tool-chevron" aria-hidden="true"><Icon name="chevron" /></span>
            </summary>
            <div className="tool-body">
              <ProviderComparison providers={romanizerRegistry.providers} cache={romanizationCache} />
            </div>
          </details>
        </aside>
      </div>

      <footer className="app-footer">
        <span>Multilingual sing-along lyrics</span>
        <span>Built by Brian Sager</span>
      </footer>
    </main>
  )
}
