import { useRef } from 'react'
import { Icon } from '../../shared/ui/Icon'
import type { CompanionStatus } from '../../domain/now-playing/windows-companion-types'
import type { LyricCandidate, LyricCandidateSearchFields } from '../../domain/lyrics-candidates/lyric-candidate-types'
import type { LyricSuggestionState } from './lyric-suggestion-state'

type Props = {
  state: LyricSuggestionState
  emptyMessage?: string
  companionStatus: CompanionStatus
  onSelect: (candidateId: string) => void
  onEdit: (candidateId: string, fields: LyricCandidateSearchFields) => void
  onDismiss: () => void
  onImportSearch: (candidateId: string) => void
}

function companionMessage(status: CompanionStatus['status']): string {
  if (status === 'disabled') return 'No song detected yet.'
  if (status === 'no-media') return 'No active media session was detected.'
  if (status === 'offline') return 'Companion is offline.'
  if (status === 'media-access-unavailable') return 'Cannot access Windows media sessions.'
  if (status === 'invalid-token') return 'Invalid companion token.'
  if (status === 'malformed') return 'Incomplete metadata received.'
  return 'Waiting for a song…'
}

function CandidateCard({ candidate, state, onSelect, onEdit, onImportSearch, onDismiss }: {
  candidate: LyricCandidate
  state: LyricSuggestionState
  onSelect: Props['onSelect']
  onEdit: Props['onEdit']
  onImportSearch: Props['onImportSearch']
  onDismiss: Props['onDismiss']
}) {
  const isDemo = candidate.sourceIdentifier === 'ChorusGlyph Demo Mode'
  const isSelected = state.selectedCandidateId === candidate.id
  const isEditing = state.status === 'edited' && state.selectedCandidateId === candidate.id
  const fields = state.searchFields ?? { title: candidate.title, artist: candidate.artist }

  return (
    <article className="item-surface space-y-2.5" data-selected={isSelected}>
      <div>
        <h3 className="m-0 font-display text-sm font-bold text-white">{candidate.title || 'Untitled track'}</h3>
        <p className="m-0 mt-0.5 text-xs text-zinc-300">{candidate.artist || 'Unknown artist'}</p>
        {candidate.album && <p className="m-0 mt-0.5 text-xs text-zinc-500">{candidate.album}</p>}
      </div>

      <p className="m-0 text-xs text-zinc-400">
        Source: {isDemo ? 'Demo' : candidate.sourceName}{candidate.sourceIdentifier && !isDemo ? ` · ${candidate.sourceIdentifier}` : ''}
      </p>

      {isEditing && (
        <div className="grid gap-2">
          <label className="field-label">
            Title
            <input
              aria-label="Edit candidate title"
              value={fields.title ?? ''}
              onChange={(event) => onEdit(candidate.id, { ...fields, title: event.target.value })}
              className="field-input"
            />
          </label>
          <label className="field-label">
            Artist
            <input
              aria-label="Edit candidate artist"
              value={fields.artist ?? ''}
              onChange={(event) => onEdit(candidate.id, { ...fields, artist: event.target.value })}
              className="field-input"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" className="btn-accent" onClick={() => onImportSearch(candidate.id)}>
          <Icon name="search" />
          <span>Prepare lyric search</span>
        </button>
        <button type="button" className="btn-ghost" onClick={() => onEdit(candidate.id, fields)}>
          Edit details
        </button>
        <button type="button" className="btn-subtle" aria-pressed={isSelected} onClick={() => onSelect(candidate.id)}>
          {isSelected ? 'Suggestion selected' : 'Select suggestion'}
        </button>
        <button type="button" className="btn-subtle" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </article>
  )
}

export function LyricSuggestions({ state, companionStatus, emptyMessage, onSelect, onEdit, onDismiss, onImportSearch }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const dismiss = () => { onDismiss(); headingRef.current?.focus() }
  const candidates = state.candidates.slice(0, 3)

  return (
    <section className="space-y-3 border-t border-white/10 pt-4" aria-labelledby="lyric-suggestions-heading">
      <h2 ref={headingRef} tabIndex={-1} id="lyric-suggestions-heading" className="m-0 font-display text-sm font-bold text-white">
        Song suggestions
      </h2>
      {state.status === 'error' && <p role="alert" className="status-error-text">{state.error}</p>}
      {state.status === 'dismissed' && <p role="status" className="helper-text">Dismissed.</p>}
      {candidates.length === 0 && state.status !== 'dismissed' && (
        <p role="status" className="helper-text">{emptyMessage ?? companionMessage(companionStatus.status)}</p>
      )}
      {candidates.length > 0 && (
        <div className="space-y-2.5" aria-label="Lyric candidates">
          {candidates.map((candidate) => (
            <CandidateCard
              key={candidate.id}
              candidate={candidate}
              state={state}
              onSelect={onSelect}
              onEdit={onEdit}
              onImportSearch={onImportSearch}
              onDismiss={dismiss}
            />
          ))}
        </div>
      )}
      {state.status === 'suggested' && candidates.length > 0 && (
        <p role="status" className="sr-only">Song suggestion available: {candidates[0].title || 'Untitled suggestion'}.</p>
      )}
    </section>
  )
}
