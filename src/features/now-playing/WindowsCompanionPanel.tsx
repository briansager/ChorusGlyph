import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import type { CompanionStatus } from '../../domain/now-playing/windows-companion-types'
import { WindowsCompanionSource } from '../../domain/now-playing/windows-companion-source'

type Props = {
  source: WindowsCompanionSource
  browserExtension?: { selected: boolean; onSelect: () => void; panel: ReactNode }
  onExistingSourceSelect?: () => void
  onStatusChange?: (status: CompanionStatus) => void
  onUseDemoNowPlayingData?: () => CompanionStatus
}

const statusLabels: Record<CompanionStatus['status'], string> = {
  disabled: 'Not connected',
  connecting: 'Connecting…',
  'connected-playing': 'Connected',
  'connected-paused': 'Connected',
  'no-media': 'Connected',
  offline: 'Not connected',
  'invalid-token': 'Connection failed',
  'media-access-unavailable': 'Connection failed',
  malformed: 'Connection failed',
}

export function WindowsCompanionPanel({ source, onStatusChange, onUseDemoNowPlayingData, browserExtension, onExistingSourceSelect }: Props) {
  const [mode, setMode] = useState<'manual' | 'companion'>('manual')
  const [token, setToken] = useState(() => source.getStoredToken() ?? '')
  const [status, setStatus] = useState<CompanionStatus>(source.getStatus())

  useEffect(() => {
    const unsubscribe = source.subscribeStatus((nextStatus) => {
      setStatus(nextStatus)
      onStatusChange?.(nextStatus)
    })
    return unsubscribe
  }, [onStatusChange, source])

  const companionSelected = mode === 'companion' && !browserExtension?.selected
  const media = status.media

  return (
    <section className="space-y-3" aria-labelledby="companion-heading">
      <h2 id="companion-heading" className="sr-only">Song metadata source</h2>

      <fieldset className="mode-radio-list">
        <legend className="sr-only">Song metadata mode</legend>
        <label className="mode-radio-item">
          <input
            type="radio"
            name="song-source"
            value="manual"
            checked={!companionSelected && !browserExtension?.selected}
            onChange={() => { onExistingSourceSelect?.(); source.disconnect(); setMode('manual') }}
          />
          <span>Manual</span>
        </label>
        <label className="mode-radio-item">
          <input
            type="radio"
            name="song-source"
            value="companion"
            checked={companionSelected}
            onChange={() => { onExistingSourceSelect?.(); setMode('companion') }}
          />
          <span>Windows companion · Optional</span>
        </label>
        {browserExtension && (
          <label className="mode-radio-item">
            <input
              type="radio"
              name="song-source"
              value="browser-extension"
              checked={browserExtension.selected}
              onChange={browserExtension.onSelect}
            />
            <span>Browser extension · Optional</span>
          </label>
        )}
      </fieldset>

      {browserExtension?.selected && browserExtension.panel}
      {!browserExtension?.selected && (
        <p className="helper-text" role="status">Connection: {statusLabels[status.status]}.</p>
      )}

      {companionSelected && (
        <div className="space-y-3 pt-1">
          <label className="field-label" htmlFor="companion-token">
            Companion token
            <input
              id="companion-token"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="off"
              placeholder="Paste local token"
              className="field-input"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { void source.connect(token) }}
              disabled={status.status === 'connecting'}
              className="btn-accent"
            >
              {status.status === 'connecting' ? 'Connecting…' : 'Connect companion'}
            </button>
            <button type="button" onClick={() => source.disconnect()} className="btn-ghost">
              Disconnect
            </button>
            <button
              type="button"
              onClick={() => { source.clearStoredToken(); setToken(''); source.disconnect(true) }}
              className="btn-subtle"
            >
              Clear saved token
            </button>
          </div>
          {status.message && <p className="helper-text">{status.message}</p>}
          {media?.available && (
            <div className="item-surface space-y-0.5 text-xs">
              <p className="m-0 font-semibold text-white">{media.title || 'Untitled media'}{media.artist ? ` — ${media.artist}` : ''}</p>
              {media.album && <p className="m-0 text-zinc-400">{media.album}</p>}
              {media.sourceApplication && <p className="m-0 text-zinc-500">{media.sourceApplication}</p>}
            </div>
          )}
        </div>
      )}

      {!browserExtension?.selected && import.meta.env.DEV && onUseDemoNowPlayingData && (
        <details className="help-disclosure">
          <summary>Connection help and demo</summary>
          <div className="mt-2">
            <button
              type="button"
              onClick={() => {
                const nextStatus = onUseDemoNowPlayingData()
                onStatusChange?.(nextStatus)
              }}
              className="btn-ghost"
            >
              Use demo now-playing data
            </button>
          </div>
        </details>
      )}
    </section>
  )
}
