import { announceWorkspaceNavigation, revealContent } from '../../shared/ui/workspace-navigation'
import { useEffect, useRef } from 'react'
import type { LyricsDocument } from '../../domain/lyrics/lyrics-types'
import { Icon } from '../../shared/ui/Icon'
import type { LyricSearchReview, ReviewedLyricResult } from './lrclib-result-review'

function RecordDetails({ item }: { item: ReviewedLyricResult }) {
  const { record } = item
  return (
    <div className="space-y-1">
      <h4 className="m-0 font-display text-sm font-bold text-white">{record.trackName || 'Untitled result'}</h4>
      <p className="m-0 text-xs text-zinc-300">{record.artistName?.trim() || 'Artist unavailable'}</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
        {record.albumName?.trim() && <span>Album: {record.albumName}</span>}
        <span>Duration: {record.duration && record.duration > 0 ? `${record.duration.toFixed(1)}s` : 'unavailable'}</span>
        <span>Language: {record.language?.trim() || 'not provided'}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
        <span className="inline-flex items-center gap-1">
          <Icon name={item.document ? 'supported' : 'unsupported'} />
          <span>{item.document ? 'Synced' : record.syncedLyrics?.trim() ? 'Invalid timing' : 'Unsynced'}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>Source: LRCLIB{record.id !== undefined ? ` · Record ${record.id}` : ''}</span>
      </div>
      <p className="m-0 pt-1 text-xs font-medium text-emerald-400">{item.match.label}</p>
      {item.match.reasons.length > 0 && (
        <ul className="m-0 pl-4 text-xs text-zinc-400 list-disc space-y-0.5">
          {item.match.reasons.map((reason) => <li key={reason}>{reason}</li>)}
        </ul>
      )}
      {item.match.languageMismatch && (
        <p className="status-warn-text text-xs">
          <Icon name="warning" /> Check the language before loading this version.
        </p>
      )}
      {item.duplicateCount > 1 && <p className="helper-text text-xs">{item.duplicateCount} identical records grouped.</p>}
    </div>
  )
}

function Preview({ item }: { item: ReviewedLyricResult }) {
  return (
    <details className="result-preview mt-2">
      <summary onClick={event => {
        const details = event.currentTarget.parentElement as HTMLDetailsElement
        if (details.open) return
        announceWorkspaceNavigation()
        requestAnimationFrame(() => { if (details.open) revealContent(details.querySelector('pre'), false) })
      }}>
        Preview details
      </summary>
      <pre>{item.record.syncedLyrics?.trim() || item.record.plainLyrics?.trim() || 'No lyric text returned.'}</pre>
    </details>
  )
}

type Props = {
  review: LyricSearchReview
  selectedKey?: string
  activeDocument?: LyricsDocument
  onSelect: (key?: string) => void
  onConfirm: () => void
}

export function LrclibResultReview({ review, selectedKey, activeDocument, onSelect, onConfirm }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const selectRefs = useRef(new Map<string, HTMLButtonElement>())
  const previousSelected = useRef<string | undefined>(undefined)
  const selected = review.results.find((item) => item.key === selectedKey)

  useEffect(() => {
    if (selected) { announceWorkspaceNavigation(); revealContent(headingRef.current, true, headingRef.current?.parentElement) }
    else if (previousSelected.current) revealContent(selectRefs.current.get(previousSelected.current) ?? null)
    previousSelected.current = selected?.key
  }, [selected?.key])

  return (
    <section className="mt-4 space-y-3" aria-labelledby="lyric-result-heading">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="lyric-result-heading" className="m-0 font-display text-sm font-bold text-white">Review lyric results</h3>
        <span role="status" className="text-xs text-zinc-400">
          {review.results.length ? `${review.results.length} result${review.results.length === 1 ? '' : 's'} available for review.` : 'No results found.'}
        </span>
      </div>

      {selected ? (
        <section className="item-surface space-y-3" data-selected="true" aria-labelledby="lyric-confirm-heading">
          <h3 id="lyric-confirm-heading" ref={headingRef} tabIndex={-1} className="m-0 font-display text-sm font-bold text-white">
            Replace active lyrics?
          </h3>
          <p className="m-0 text-xs text-zinc-400">
            Current: {activeDocument?.title || 'Current track'}{activeDocument?.artist ? ` · ${activeDocument.artist}` : ''}
          </p>
          <RecordDetails item={selected} />
          <Preview item={selected} />
          <div className="flex flex-wrap gap-2 pt-1">
            <button className="btn-accent" type="button" onClick={onConfirm} disabled={!selected.document}>
              Confirm replacement
            </button>
            <button className="btn-ghost" type="button" onClick={() => onSelect(undefined)}>
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-2.5">
          {review.results.map((item) => (
            <article className="item-surface space-y-2" key={item.key} aria-label={'Lyric result: ' + (item.record.trackName || 'Untitled result')}>
              <RecordDetails item={item} />
              <Preview item={item} />
              {item.unavailableReason && (
                <p className="helper-text text-xs">{item.unavailableReason} Use timed manual input or a local LRC file instead.</p>
              )}
              <button
                type="button"
                className="btn-ghost w-full"
                disabled={!item.document}
                ref={(element) => { if (element) selectRefs.current.set(item.key, element); else selectRefs.current.delete(item.key) }}
                onClick={() => onSelect(item.key)}
              >
                Select lyrics
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
