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

type LyricsSourcePanelProps = {
  onAttentionChange?: (message: string | undefined) => void
  onLoaded: (document: LyricsDocument, reveal?: boolean) => void
  activeDocument?: LyricsDocument
  searchPrefill?: LyricMatchReference
  candidateSearchActive?: boolean
  onCandidateSearchCancel?: () => void
  lrclibClient?: Pick<LrclibClient, 'searchLyrics'>
}
const pasteSource = new PasteTextLyricsSource()
const fileSource = new LrcFileLyricsSource()
const defaultLrclibClient = new LrclibClient()

export function LyricsSourcePanel({ onAttentionChange, onLoaded, activeDocument, searchPrefill, candidateSearchActive = false, onCandidateSearchCancel, lrclibClient = defaultLrclibClient }: LyricsSourcePanelProps) {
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
    onAttentionChange?.(error ?? lrclibError ?? (selectedKey ? 'Review the selected lyrics and confirm replacement.' : undefined))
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
    setLrclibStatus('Loaded ' + (chosen.document.title || 'track') + ' by ' + (chosen.document.artist || 'unknown artist') + ' from LRCLIB.')
  }
  const cancelReview = () => {
    invalidateReview()
    setLrclibStatus('Search canceled. Active lyrics remain unchanged.')
    focusPreparedSearch.current = true
  }
  return (
    <section className="rounded-2xl border border-blue-800/60 bg-blue-950/30 p-5 sm:p-7" aria-label="Load local lyrics">
      <div>
        <h2 className="mt-2 text-xl font-semibold text-white">Load lyrics</h2>
        <p className="mt-2 text-sm leading-6 text-blue-100/70">
          Paste timed text or open an LRC file. Both stay on this device.
        </p>
      </div>

      <div className="local-load-grid">
        <div>
          <label className="text-sm font-medium text-slate-200" htmlFor="lrc-text">
            <Icon name="manual" />Timed LRC text
          </label>
          <textarea
            ref={pasteInputRef}
            id="lrc-text"
            aria-describedby="lrc-format local-load-error"
            value={pastedText}
            onChange={(event) => setPastedText(event.target.value)}
            placeholder="[00:00.00]Write your own timed line"
            rows={3}
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-3 font-mono text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-400/30"
          />
          <p id="lrc-format" className="helper">Include timestamps, for example <code>[00:04.50]Your lyric line</code>.</p>
          <button
            type="button"
            onClick={() => loadDocument(() => pasteSource.load({ text: pastedText }))}
            disabled={isLoading}
            className="mt-3 rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            <Icon name="manual" />Load pasted text
          </button>
        </div>

        <div>
          <label className="text-sm font-medium text-slate-200" htmlFor="lrc-file">
            <Icon name="upload" />Local LRC file
          </label>
          <input
            ref={fileInputRef}
            id="lrc-file"
            aria-describedby="file-format local-load-error"
            type="file"
            accept=".lrc,text/plain"
            onChange={(event) => setSelectedFile(event.target.files?.[0])}
            className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-900 text-sm text-slate-300 file:mr-3 file:border-0 file:bg-slate-800 file:px-3 file:py-3 file:text-sm file:font-medium file:text-blue-200 hover:file:bg-slate-700"
          />
          <p id="file-format" className="helper">Choose a .lrc text file, then select Load local file.</p>
          <button
            type="button"
            onClick={() => loadDocument(() => fileSource.load({ file: selectedFile }))}
            disabled={isLoading}
            className="mt-3 rounded-lg border border-blue-500/70 px-4 py-2 text-sm font-semibold text-blue-100 transition hover:bg-blue-500/15 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            <Icon name="upload" />Load local file
          </button>
        </div>
      </div>

      <div className="mt-8 border-t border-blue-800/50 pt-6">
        <h2 className="mt-2 text-xl font-semibold text-white">Search LRCLIB</h2>
        <p className="mt-2 text-sm leading-6 text-blue-100/70">
          Search sends the title and artist to LRCLIB. Review and confirm before replacing your lyrics.
        </p>
        {candidateSearchActive && <p role="status" className="prepared-notice">Search prepared from suggested song. Review the details, then search LRCLIB.</p>}
        {candidateSearchActive && searchPrefill && <p className="helper">Detected title: {searchPrefill.title || 'Unavailable'}{searchPrefill.artist ? ' · Detected artist: ' + searchPrefill.artist : ''}. Original suggestion metadata is preserved.</p>}
        <details className="help-disclosure"><summary>Search help</summary>
        <p id="lrclib-normalization-help" className="helper">The editable title is normalized search text. Search LRCLIB tries up to three queries, only continuing after empty results. Fallbacks may omit a Latin translation annotation or the artist constraint; musical versions stay in the title.</p>
        <p className="helper">Duration is optional and used only on this device to compare results. A prepared search compares the suggested title, artist, album and language, with your reviewed duration. Missing metadata is not guessed.</p>
        </details>
        <div className="search-fields">
          <label className="text-sm text-slate-200">
            Track title (required)
            <input
              ref={titleInputRef}
              aria-label="LRCLIB track title"
              aria-describedby="lrclib-error lrclib-normalization-help"
              value={lrclibTitle}
              onChange={(event) => { invalidateReview(); setLrclibTitle(event.target.value) }}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/30"
            />
          </label>
          <label className="text-sm text-slate-200">
            Artist (optional)
            <input
              aria-label="LRCLIB artist"
              aria-describedby="lrclib-error"
              value={lrclibArtist}
              onChange={(event) => { invalidateReview(); setLrclibArtist(event.target.value) }}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/30"
            />
          </label>
          <label className="text-sm text-slate-200">
            Duration (seconds, optional)
            <input
              aria-label="LRCLIB duration"
              aria-describedby="lrclib-error"
              type="number"
              min="1"
              step="0.1"
              value={lrclibDuration}
              onChange={(event) => { invalidateReview(); setLrclibDuration(event.target.value) }}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-400/30"
            />
          </label>
        </div>
        <button
          id="lrclib-search-button"
          ref={searchButtonRef}
          type="button"
          onClick={lookupLrclib}
          disabled={isLoading || isLrclibLoading}
          className="mt-4 rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-300"
        >
          <Icon name={isLrclibLoading ? 'loading' : 'search'} />{isLrclibLoading ? 'Searching…' : 'Search LRCLIB'}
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
            className="ml-2 mt-4 rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            <Icon name="cancel" />Cancel candidate search
          </button>
        )}
        {searchAttempts.length > 0 && <div className="helper" role="status" aria-label="LRCLIB queries used">
          <p>Search text used:</p>
          <ol>{searchAttempts.map((query, index) => <li key={index}>{query.trackName}{query.artistName ? ' · Artist: ' + query.artistName : ' · Without artist constraint'}</li>)}</ol>
        </div>}
        <div ref={searchOutcome} className="search-outcome">
        {review && <LrclibResultReview review={review} selectedKey={selectedKey} activeDocument={activeDocument} onSelect={setSelectedKey} onConfirm={confirmSelection} />}
        {(review || isLrclibLoading || lrclibError) && <div className="review-actions">
          <div className="action-row">
            {!selectedKey && <button type="button" onClick={cancelReview}><Icon name="cancel" />Cancel</button>}
            <button type="button" onClick={() => { invalidateReview(); titleInputRef.current?.focus() }}><Icon name="search" />Search again</button>
            <button type="button" onClick={() => { invalidateReview(); pasteInputRef.current?.focus() }}><Icon name="manual" />Use manual input</button>
            <button type="button" onClick={() => { invalidateReview(); fileInputRef.current?.focus() }}><Icon name="upload" />Import local LRC</button>
          </div>
          <p className="helper">Search again lets you edit the form; choose Search LRCLIB to send another request. For local loading, enter timed text or choose a file, then use its Load button.</p>
        </div>}
        {lrclibStatus && <p className="helper" role="status">{lrclibStatus}</p>}
        {lrclibError && <p id="lrclib-error" className="mt-3 text-sm text-red-200" role="alert"><Icon name="error" /> {lrclibError}</p>}
        </div>
      </div>

      {error && (
        <p ref={localError} tabIndex={-1} id="local-load-error" role="alert" className="mt-4 rounded-lg border border-red-400/40 bg-red-950/30 px-3 py-2 text-sm text-red-200">
          <Icon name="error" /> {error}
        </p>
      )}
    </section>
  )
}
