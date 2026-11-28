import { vi } from 'vitest'
import type { ExtensionApi, MessageListener, Tab } from '../../extension/src/chrome-api'
import { EXTENSION_CHANNEL, type BrowserMedia, type MediaPacket, type BridgeRequest, type BridgeResponse } from '../domain/now-playing/browser-extension-protocol'
export const APP_ORIGIN = 'http://127.0.0.1:5173'
export const youtubeUrl = 'https://www.youtube.com/watch?v=DemoVideo01'
export const youtubePlaying: BrowserMedia = {
  title: 'Self-written morning video', artist: 'Original Demo Channel', playbackState: 'playing',
  position: 12, duration: 120, playbackRate: 1, seeking: false, advancing: true, sourceSite: 'youtube', mediaIdentity: 'youtube:DemoVideo01',
}
export const youtubePaused: BrowserMedia = { ...youtubePlaying, playbackState: 'paused', advancing: false }
export const spotifyPlaying: BrowserMedia = {
  title: 'Self-written Spotify fixture', artist: 'Original Fixture Artist', album: 'Self-written Fixture Album',
  playbackState: 'playing', position: 12, duration: 120, sourceSite: 'spotify', mediaIdentity: 'spotify:Abcdefghijklmnopqrstuv',
}
export const changedSong: BrowserMedia = { ...youtubePlaying, title: 'Another original fixture', mediaIdentity: 'youtube:DemoVideo02' }
export const positionOnly: BrowserMedia = { ...youtubePlaying, position: 45 }
export function mediaPacket(media?: BrowserMedia, overrides: Partial<MediaPacket> = {}): MediaPacket {
  return { type: 'media-update', version: 2, session: 'fixture-session', revision: 1, observedAt: Date.now(),
    status: media ? 'song-detected' : 'no-media', ...(media ? { media } : {}), ...overrides }
}
export function reply(request: BridgeRequest, overrides: Partial<BridgeResponse> = {}): BridgeResponse {
  return { channel: EXTENSION_CHANNEL, version: 2, direction: 'to-page', requestId: request.requestId,
    workerSession: 'fixture-worker', revision: 1, observedAt: Date.now(), status: 'song-detected', media: youtubePlaying, sample: { session: 'fixture-session', revision: 1, observedAt: Date.now() }, ...overrides,
    ...((overrides.status && overrides.status !== 'song-detected') ? { sample: undefined } : {}) }
}
function event<T>() {
  const listeners = new Set<T>()
  return { listeners, addListener: (listener: T) => { listeners.add(listener) }, removeListener: (listener: T) => { listeners.delete(listener) } }
}
export function fakeChrome() {
  return {
    runtime: { id: 'fixture-extension', onMessage: event<MessageListener>(), sendMessage: vi.fn<ExtensionApi['runtime']['sendMessage']>() },
    tabs: {
      query: vi.fn<ExtensionApi['tabs']['query']>().mockResolvedValue([]),
      sendMessage: vi.fn<ExtensionApi['tabs']['sendMessage']>(),
      onRemoved: event<(id: number) => void>(),
      onUpdated: event<(id: number, change: { status?: string; url?: string }, tab: Tab) => void>(),
    },
  }
}
export function fakeWindow(origin = APP_ORIGIN) {
  const listeners = new Set<EventListener>()
  const raw = {
    location: { origin }, postMessage: vi.fn(),
    addEventListener: (_name: string, listener: EventListener) => { listeners.add(listener) },
    removeEventListener: (_name: string, listener: EventListener) => { listeners.delete(listener) },
  }
  const windowRef = raw as unknown as Window
  return {
    raw, windowRef, listeners,
    dispatch: (data: unknown, changes: Partial<MessageEvent> = {}) => {
      const event = { data, source: windowRef, origin, ...changes } as MessageEvent
      for (const listener of [...listeners]) listener(event)
    },
    lastRequest: () => raw.postMessage.mock.lastCall![0] as BridgeRequest,
  }
}
export const youtubeHtml = '<ytd-watch-flexy video-id="DemoVideo01"><ytd-watch-metadata><h1><yt-formatted-string>Self-written morning video</yt-formatted-string></h1><div id="owner"><ytd-channel-name><a>Original Demo Channel</a></ytd-channel-name></div></ytd-watch-metadata><div id="movie_player"><video class="html5-main-video"></video></div></ytd-watch-flexy>'
export const spotifyHtml = '<div data-testid="now-playing-widget"><a data-testid="context-item-link" href="/track/Abcdefghijklmnopqrstuv">Self-written Spotify fixture</a><span data-testid="context-item-info-artist">Original Fixture Artist</span><span data-testid="context-item-info-album">Self-written Fixture Album</span></div><button data-testid="control-button-playpause" aria-label="Pause"></button><span data-testid="playback-position">0:12</span><span data-testid="playback-duration">2:00</span>'
export function youtubeDocument(paused = false): Document {
  const doc = document.implementation.createHTMLDocument()
  doc.body.innerHTML = youtubeHtml
  Object.defineProperties(doc.querySelector('video')!, {
    paused: { value: paused }, ended: { value: false }, readyState: { value: 4 },
    currentTime: { value: 12 }, duration: { value: 120 },
  })
  return doc
}

export const noMedia = mediaPacket()
export const missingArtist = { ...youtubePlaying, artist: undefined }
export const unsupportedPage = mediaPacket(undefined, { status: 'unsupported-page' })
export const extensionUnavailable = { status: 'not-installed' as const }
export const staleMetadata = mediaPacket(youtubePlaying, { observedAt: Date.now() - 16000 })
