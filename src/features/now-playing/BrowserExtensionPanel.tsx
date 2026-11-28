import type { BrowserExtensionSource, BrowserExtensionStatus } from '../../domain/now-playing/browser-extension-source'
export const extensionStatusLabels = {
  'not-installed': 'Extension not installed',
  'installed-disconnected': 'Extension installed but disconnected',
  'no-media': 'No supported media detected',
  'song-detected': 'Song detected',
  'unsupported-page': 'Unsupported page',
}
export function BrowserExtensionPanel({ source, status }: { source: BrowserExtensionSource; status: BrowserExtensionStatus }) {
  const disconnected = status.status === 'not-installed' || status.status === 'installed-disconnected'
  return <div className="mt-4" aria-labelledby="browser-extension-heading">
    <h3 id="browser-extension-heading">Browser extension · Optional prototype</h3>
    <p className="helper" role="status">{extensionStatusLabels[status.status]}</p>
    {status.status === 'not-installed' && <p className="helper">No extension response. Install or enable it and refresh this tab. A disabled extension or blocked site access can also prevent detection.</p>}
    {status.status === 'installed-disconnected' && <p className="helper">Choose Connect extension to read supported browser-tab metadata. After extension reloads, refresh this page and the media tabs.</p>}
    {status.status === 'no-media' && <p className="helper">Open a supported player. Unavailable or unrecognized player controls are treated as no media, without guessing.</p>}
    {status.status === 'unsupported-page' && <p className="helper">Use a YouTube watch page or Spotify Web. Shorts, embedded players and other sites are outside this prototype.</p>}
    {status.media && <div className="mt-3">
      <p>{status.media.title}</p>
      {status.media.artist && <p className="helper">{status.media.sourceSite === 'youtube' ? 'Channel' : 'Artist'}: {status.media.artist}</p>}
      {status.media.album && <p className="helper">Album: {status.media.album}</p>}
      <p className="helper">{status.media.playbackState === 'playing' ? 'Playing' : 'Paused'} · {status.media.sourceSite === 'youtube' ? 'YouTube' : 'Spotify Web'}</p>
    </div>}
    <details className="help-disclosure"><summary>Supported players and privacy</summary>
    <p className="helper">Browser tabs only: YouTube watch pages and compatible Spotify Web player UI. No Spotify desktop, VLC, games, or other Windows applications.</p>
    <p className="helper">Metadata stays in memory. Detection never searches LRCLIB or replaces active lyrics. In Active lyrics, choose Follow browser timing to associate the loaded lyrics with this media.</p>
    </details>
    <div className="action-row">
      {disconnected ? <><button type="button" className="primary" onClick={() => source.connect()}>Connect extension</button>
        <button type="button" onClick={() => source.start()}>Check extension</button></> :
        <button type="button" onClick={() => source.disconnect()}>Disconnect extension</button>}
    </div>
  </div>
}
