import { announceWorkspaceNavigation, isContentOpen, revealContent, watchRevealIntent } from '../../shared/ui/workspace-navigation'
import { Icon } from '../../shared/ui/Icon'
import { useEffect, useRef, useState } from 'react'
import type { LyricsDocument } from '../../domain/lyrics/lyrics-types'
import { buildLrclibSearchPlan, normalizeSearchTitle, normalizeSearchArtist } from '../../domain/lyrics/lrclib-search-normalization'
import type { LrclibSearch, LrclibSearchResult, LyricMatchReference } from '../../domain/lyrics/lrclib-types'
import { LrcFileLyricsSource } from '../../domain/lyrics/lrc-file-source'
import { LrclibClient } from '../../domain/lyrics/lrclib-client'
import { PasteTextLyricsSource } from '../../domain/lyrics/paste-text-source'
import { LrclibResultReview } from './LrclibResultReview'
import { reviewLyricResults, type LyricSearchReview } from './lrclib-result-review'
import { quickSampleTracks } from '../synced-lyrics/lyric-fixtures'

type LyricsSourcePanelProps = {
  onAttentionChange?: (message: string | undefined) => void
  onLoaded: (document: LyricsDocument, reveal?: boolean, preferredProviderId?: string) => void
  activeDocument?: LyricsDocument
  searchPrefill?: LyricMatchReference
  candidateSearchActive?: boolean
  onCandidateSearchCancel?: () => void
  lrclibClient?: Pick<LrclibClient, 'searchLyrics'>
}

const pasteSource = new PasteTextLyricsSource()
const fileSource = new LrcFileLyricsSource()
const defaultLrclibClient = new LrclibClient()

export function LyricsSourcePanel({
  onAttentionChange,
  onLoaded,
  activeDocument,
  searchPrefill,
  candidateSearchActive = false,
  onCandidateSearchCancel,
  lrclibClient = defaultLrclibClient,
}: LyricsSourcePanelProps) {
  const [pastedText, setPastedText] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | undefined>()
  const [error, setError] = useState<string>()
  const [lrclibTitle, setLrclibTitle] = useState('')
  const [lrclibArtist, setLrclibArtist] = useState('')
  const [lrclibDuration, setLrclibDuration] = useState('')
  const [lrclibError, setLrclibError] = useState<string>()
  const [lrclibStatus, setLrclibStatus] = useState<string>()
  const [isLoading, setIsLoading] = useState(false)
  const [isLrclibLoading, setIsLrclibLoading] = useState(false)
  const [searchAttempts, setSearchAttempts] = useState<LrclibSearch[]>([])
  const [review, setReview] = useState<LyricSearchReview>()
  const [selectedKey, setSelectedKey] = useState<string>()

  useEffect(() => {
    onAttentionChange?.(error ?? lrclibError ?? (selectedKey ? 'Review and confirm replacement.' : undefined))
  }, [error, lrclibError, selectedKey, onAttentionChange])

  const pasteInputRef = useRef<HTMLTextAreaElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const searchOutcome = useRef<HTMLDivElement>(null)
  const localError = useRef<HTMLParagraphElement>(null)
  const revealTicket = useRef<ReturnType<typeof watchRevealIntent> | undefined>(undefined)
  const pendingReveal = useRef<'search' | 'local' | undefined>(undefined)
  const [revealRequest, setRevealRequest] = useState(0)

  const startReveal = (target: 'search' | 'local') => {
    revealTicket.current?.cancel()
    announceWorkspaceNavigation()
    revealTicket.current = watchRevealIntent()
    pendingReveal.current = target
    setRevealRequest(value => value + 1)
  }

  useEffect(() => {
    const target = pendingReveal.current
    if (!target || (target === 'search' ? isLrclibLoading || (!review && !lrclibError) : isLoading || !error)) return
    const allowed = revealTicket.current?.finish()
    revealTicket.current = undefined
    pendingReveal.current = undefined
    if (allowed) {
      const element = target === 'search' ? searchOutcome.current?.querySelector<HTMLElement>('h3, [role="alert"]') : localError.current
      if (element) { element.tabIndex = -1; revealContent(element, true, target === 'search' ? searchOutcome.current : element) }
    }
  }, [review, lrclibError, error, isLrclibLoading, isLoading, revealRequest])

  const searchRunRef = useRef(0)
  const focusPreparedSearch = useRef(false)

  const invalidateReview = () => {
    revealTicket.current?.cancel()
    revealTicket.current = undefined
    pendingReveal.current = undefined
    searchRunRef.current += 1
    setIsLrclibLoading(false)
    setSearchAttempts([])
    setReview(undefined)
    setSelectedKey(undefined)
    setLrclibError(undefined)
    setLrclibStatus(undefined)
  }

  useEffect(() => {
    invalidateReview()
    if (searchPrefill) {
      setLrclibTitle(normalizeSearchTitle(searchPrefill.title, searchPrefill.artist))
      setLrclibArtist(normalizeSearchArtist(searchPrefill.artist))
      setLrclibDuration(searchPrefill.duration && searchPrefill.duration > 0 ? String(searchPrefill.duration) : '')
    }
    if (candidateSearchActive) focusPreparedSearch.current = true
  }, [candidateSearchActive, searchPrefill])

  useEffect(() => {
    if (focusPreparedSearch.current && !isLoading && !isLrclibLoading) {
      searchButtonRef.current?.focus()
      focusPreparedSearch.current = false
    }
  })

  useEffect(() => () => { searchRunRef.current += 1; revealTicket.current?.cancel() }, [])

  const loadDocument = async (load: () => Promise<LyricsDocument>) => {
    invalidateReview()
    setError(undefined)
    startReveal('local')
    setIsLoading(true)
    try {
      const loaded = await load()
      const reveal = Boolean(revealTicket.current?.finish()) && Boolean(pasteInputRef.current && isContentOpen(pasteInputRef.current))
      revealTicket.current = undefined
      pendingReveal.current = undefined
      onLoaded(loaded, reveal)
      setPastedText('')
      setSelectedFile(undefined)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to load lyrics.')
    } finally { setIsLoading(false) }
  }

  const lookupLrclib = async () => {
    if (isLoading || isLrclibLoading) return
    invalidateReview()
    startReveal('search')
    const searchRun = searchRunRef.current
    const duration = lrclibDuration.trim() ? Number(lrclibDuration) : undefined
    const searchPlan = buildLrclibSearchPlan(lrclibTitle, lrclibArtist)
    if (!searchPlan.length) {
      setLrclibError('Enter a track title before searching LRCLIB.')
      return
    }
    if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0)) {
      setLrclibError('Enter a positive duration in seconds or leave it empty.')
      return
    }
    const fromCandidate = Boolean(candidateSearchActive && searchPrefill)
    const reference: LyricMatchReference = fromCandidate ? { ...searchPrefill, duration } : { title: lrclibTitle, artist: lrclibArtist, duration }
    setIsLrclibLoading(true)
    try {
      let records: LrclibSearchResult[] = []
      const attempts: LrclibSearch[] = []
      for (const query of searchPlan) {
        if (searchRun !== searchRunRef.current) return
        attempts.push(query)
        setSearchAttempts([...attempts])
        records = await lrclibClient.searchLyrics(query)
        if (searchRun !== searchRunRef.current) return
        if (records.length) break
      }
      setReview(reviewLyricResults(records, reference, fromCandidate))
    } catch (caughtError) {
      if (searchRun !== searchRunRef.current) return
      setLrclibError(caughtError instanceof Error ? caughtError.message : 'Unable to look up lyrics.')
    } finally {
      if (searchRun === searchRunRef.current) setIsLrclibLoading(false)
    }
  }

  const confirmSelection = () => {
    const chosen = review?.results.find((item) => item.key === selectedKey)
    if (!chosen?.document || isLoading || isLrclibLoading) return
    onLoaded(chosen.document)
    invalidateReview()
    setLrclibStatus(`Loaded ${chosen.document.title || 'track'}.`)
  }

  const cancelReview = () => {
    invalidateReview()
    setLrclibStatus('Search canceled.')
    focusPreparedSearch.current = true
  }

  return (
    <section className="space-y-6" aria-label="Load local lyrics">
      {/* Search LRCLIB */}
      <div className="space-y-3">
        <div>
          <h2 className="m-0 font-display text-sm font-bold text-white">Search LRCLIB</h2>
          <p className="helper-text">Find synced lyrics by song title.</p>
        </div>

        {candidateSearchActive && (
          <p role="status" className="item-surface text-xs text-emerald-300">
            Ready to search from detected song.
          </p>
        )}
        {candidateSearchActive && searchPrefill && (
          <p className="helper-text text-xs">
            Detected title: {searchPrefill.title || 'Unavailable'}{searchPrefill.artist ? ` · ${searchPrefill.artist}` : ''}
          </p>
        )}

        <div className="space-y-2.5">
          <label className="field-label">
            Track title
            <input
              ref={titleInputRef}
              aria-label="LRCLIB track title"
              aria-describedby="lrclib-error"
              placeholder="Song name"
              value={lrclibTitle}
              onChange={(event) => { invalidateReview(); setLrclibTitle(event.target.value) }}
              onKeyDown={(event) => { if (event.key === 'Enter') void lookupLrclib() }}
              className="field-input"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="field-label">
              Artist
              <input
                aria-label="LRCLIB artist"
                aria-describedby="lrclib-error"
                placeholder="Optional"
                value={lrclibArtist}
                onChange={(event) => { invalidateReview(); setLrclibArtist(event.target.value) }}
                onKeyDown={(event) => { if (event.key === 'Enter') void lookupLrclib() }}
                className="field-input"
              />
            </label>
            <label className="field-label">
              Duration (s)
              <input
                aria-label="LRCLIB duration"
                aria-describedby="lrclib-error"
                placeholder="Optional"
                type="number"
                min="1"
                step="0.1"
                value={lrclibDuration}
                onChange={(event) => { invalidateReview(); setLrclibDuration(event.target.value) }}
                className="field-input font-mono-tabular"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            id="lrclib-search-button"
            ref={searchButtonRef}
            type="button"
            onClick={lookupLrclib}
            disabled={isLoading || isLrclibLoading}
            className="btn-accent"
          >
            <Icon name={isLrclibLoading ? 'loading' : 'search'} />
            <span>{isLrclibLoading ? 'Searching…' : 'Search LRCLIB'}</span>
          </button>
          {candidateSearchActive && (
            <button
              type="button"
              onClick={() => {
                invalidateReview()
                setLrclibTitle('')
                setLrclibArtist('')
                setLrclibDuration('')
                focusPreparedSearch.current = true
                onCandidateSearchCancel?.()
              }}
              className="btn-subtle"
            >
              Cancel candidate search
            </button>
          )}
        </div>

        <details className="help-disclosure">
          <summary>Search help</summary>
          <p className="helper-text">Tries up to 3 fallback queries if no exact match is found.</p>
        </details>

        {searchAttempts.length > 0 && (
          <div className="sr-only" role="status" aria-label="LRCLIB queries used">
            {searchAttempts.map((query, index) => (
              <span key={index}>{query.trackName}{query.artistName ? ` · Artist: ${query.artistName}` : ''}</span>
            ))}
          </div>
        )}

        <div ref={searchOutcome} className="search-outcome">
          {review && (
            <LrclibResultReview
              review={review}
              selectedKey={selectedKey}
              activeDocument={activeDocument}
              onSelect={setSelectedKey}
              onConfirm={confirmSelection}
            />
          )}
          {(review || isLrclibLoading || lrclibError) && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
              {!selectedKey && <button type="button" className="btn-subtle" onClick={cancelReview}>Cancel</button>}
              <button type="button" className="btn-subtle" onClick={() => { invalidateReview(); titleInputRef.current?.focus() }}>Search again</button>
              <button type="button" className="btn-subtle" onClick={() => { invalidateReview(); pasteInputRef.current?.focus() }}>Use manual input</button>
              <button type="button" className="btn-subtle" onClick={() => { invalidateReview(); fileInputRef.current?.focus() }}>Import local LRC</button>
            </div>
          )}
          {lrclibStatus && <p className="helper-text" role="status">{lrclibStatus}</p>}
          {lrclibError && <p id="lrclib-error" className="status-error-text" role="alert"><Icon name="error" /> {lrclibError}</p>}
        </div>
      </div>

      {/* Quick Multilingual Samples */}
      <div className="border-t border-white/10 pt-5">
        <p className="m-0 mb-2 font-display text-sm font-bold text-white">Try a sample</p>
        <div className="space-y-1">
          {quickSampleTracks.map((sample) => {
            const isCurrent = activeDocument?.title === sample.document.title && activeDocument?.sourceId === 'sample'
            return (
              <button
                key={sample.id}
                type="button"
                className="sample-track-row"
                data-active={isCurrent}
                onClick={() => onLoaded(sample.document, true, sample.providerId)}
              >
                <span className="min-w-0 truncate">
                  <span className="block truncate text-sm font-medium text-white">{sample.document.title}</span>
                  <span className="block text-xs text-zinc-400">{sample.languageLabel}</span>
                </span>
                <span className="text-xs font-medium text-emerald-400 shrink-0">{isCurrent ? 'Playing' : 'Load'}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Local Import: Paste & File */}
      <div className="border-t border-white/10 pt-5 space-y-4">
        <h2 className="m-0 font-display text-sm font-bold text-white">Load lyrics</h2>

        <div>
          <label className="field-label" htmlFor="lrc-text">
            Timed LRC text
          </label>
          <textarea
            ref={pasteInputRef}
            id="lrc-text"
            aria-describedby="local-load-error"
            value={pastedText}
            onChange={(event) => setPastedText(event.target.value)}
            placeholder="[00:00.00]Your lyric line"
            rows={3}
            className="field-textarea font-mono-tabular text-xs"
          />
          <button
            type="button"
            onClick={() => loadDocument(() => pasteSource.load({ text: pastedText }))}
            disabled={isLoading}
            className="btn-ghost mt-2.5 w-full"
          >
            Load pasted text
          </button>
        </div>

        <div>
          <label className="field-label" htmlFor="lrc-file">
            Local LRC file
          </label>
          <input
            ref={fileInputRef}
            id="lrc-file"
            aria-describedby="local-load-error"
            type="file"
            accept=".lrc,text/plain"
            onChange={(event) => setSelectedFile(event.target.files?.[0])}
            className="field-file"
          />
          <button
            type="button"
            onClick={() => loadDocument(() => fileSource.load({ file: selectedFile }))}
            disabled={isLoading}
            className="btn-ghost mt-2.5 w-full"
          >
            Load local file
          </button>
        </div>

        {error && (
          <p ref={localError} tabIndex={-1} id="local-load-error" role="alert" className="status-error-text">
            <Icon name="error" /> {error}
          </p>
        )}
      </div>
    </section>
  )
}
