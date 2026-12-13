import type { BrowserExtensionSource, BrowserExtensionStatus } from '../../domain/now-playing/browser-extension-source'

export const extensionStatusLabels = {
  'not-installed': 'Extension not installed',
  'installed-disconnected': 'Extension installed but disconnected',
  'no-media': 'Connected · No supported media detected',
  'song-detected': 'Connected · Song detected',
  'unsupported-page': 'Connected · Unsupported page',
  'selection-required': 'Connected · Choose a YouTube tab',
}

export function BrowserExtensionPanel({ source, status }: { source: BrowserExtensionSource; status: BrowserExtensionStatus }) {
  const disconnected = status.status === 'not-installed' || status.status === 'installed-disconnected'

  return (
    <div className="mt-3 space-y-3" aria-labelledby="browser-extension-heading">
      <div>
        <h3 id="browser-extension-heading" className="m-0 font-display text-sm font-bold text-white">Browser extension</h3>
        <p className="helper-text" role="status">{extensionStatusLabels[status.status]}</p>
      </div>

      {status.status === 'not-installed' && (
        <p className="helper-text">Install or enable the extension and refresh this tab.</p>
      )}
      {status.status === 'installed-disconnected' && (
        <p className="helper-text">Connect to detect YouTube tabs.</p>
      )}
      {status.status === 'no-media' && (
        <p className="helper-text">Open a YouTube watch page to sync.</p>
      )}
      {status.status === 'unsupported-page' && (
        <p className="helper-text">Open a standard YouTube watch page.</p>
      )}
      {status.status === 'selection-required' && (
        <p className="helper-text">Play only the intended YouTube tab to sync.</p>
      )}

      {status.media && (
        <div className="item-surface space-y-0.5">
          <p className="m-0 text-sm font-semibold text-white">{status.media.title}</p>
          {status.media.artist && (
            <p className="m-0 text-xs text-zinc-400">
              {status.media.sourceSite === 'youtube' ? 'Channel' : 'Artist'}: {status.media.artist}
            </p>
          )}
          {status.media.album && <p className="m-0 text-xs text-zinc-500">Album: {status.media.album}</p>}
          <p className="m-0 text-xs text-emerald-400">
            {status.media.playbackState === 'playing' ? 'Playing' : 'Paused'} · {status.media.sourceSite === 'youtube' ? 'YouTube' : 'Spotify Web'}
            {status.media.position !== undefined && Number.isFinite(status.media.position) && (
              <> · <span className="font-mono-tabular">
                {`${Math.floor(status.media.position / 60)}:${Math.floor(status.media.position % 60).toString().padStart(2, '0')}`}
                {status.media.duration !== undefined && Number.isFinite(status.media.duration)
                  ? ` / ${Math.floor(status.media.duration / 60)}:${Math.floor(status.media.duration % 60).toString().padStart(2, '0')}`
                  : ''}
              </span></>
            )}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {disconnected ? (
          <>
            <button type="button" className="btn-accent" onClick={() => source.connect()}>Connect extension</button>
            <button type="button" className="btn-ghost" onClick={() => source.start()}>Check extension</button>
          </>
        ) : (
          <button type="button" className="btn-ghost" onClick={() => source.disconnect()}>Disconnect extension</button>
        )}
      </div>

      <details className="help-disclosure">
        <summary>Supported players</summary>
        <p className="helper-text">Supports YouTube watch pages. No Spotify desktop, VLC, games, or other desktop apps.</p>
      </details>
    </div>
  )
}
