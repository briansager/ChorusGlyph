import { mediaSite, type BrowserMedia, type MediaStatus } from '../../src/domain/now-playing/browser-extension-protocol'
export type Reading = { status: MediaStatus; media?: BrowserMedia }
const clean = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 300) || undefined
const time = (value: number) => Number.isFinite(value) && value >= 0 && value <= 86400 ? value : undefined
function clock(value?: string): number | undefined {
  if (!value || !/^\d{1,3}:\d{2}(?::\d{2})?$/.test(value)) return undefined
  const parts = value.split(':').map(Number)
  if (parts.slice(1).some((part) => part > 59)) return undefined
  return time(parts.reduce((sum, part) => sum * 60 + part, 0))
}
const firstText = (document: Document, selectors: readonly string[]) => {
  for (const selector of selectors) {
    const value = clean(document.querySelector(selector))
    if (value) return value
  }
  return undefined
}
const YOUTUBE_TITLE_SELECTORS = [
  'ytd-watch-metadata h1 yt-formatted-string',
  'ytd-watch-metadata #title h1',
  'ytd-watch-metadata h1',
  '#title h1 yt-formatted-string',
  'ytd-video-primary-info-renderer h1',
] as const
const YOUTUBE_CHANNEL_SELECTORS = [
  'ytd-watch-metadata #owner ytd-channel-name a',
  'ytd-watch-metadata #upload-info ytd-channel-name a',
  '#owner ytd-channel-name a',
  'ytd-video-owner-renderer ytd-channel-name a',
] as const
export function readMedia(document: Document, href: string): Reading {
  const site = mediaSite(href)
  if (!site) return { status: 'unsupported-page' }
  const url = new URL(href)
  if (site === 'youtube') {
    const id = url.searchParams.get('v')
    if (url.pathname !== '/watch' || !id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return { status: 'unsupported-page' }
    // Require the player and page identity to agree during YouTube SPA navigation.
    const page = document.querySelector(`ytd-watch-flexy[video-id="${id}"]`) ??
      document.querySelector(`ytd-watch-grid[video-id="${id}"]`) ??
      document.querySelector('ytd-watch-flexy[video-id]') ??
      document.querySelector('ytd-watch-grid[video-id]') ??
      document.querySelector('ytd-watch-flexy, ytd-watch-grid')
    const video = document.querySelector<HTMLVideoElement>('#movie_player video.html5-main-video') ??
      document.querySelector<HTMLVideoElement>('#movie_player video[src]') ??
      document.querySelector<HTMLVideoElement>('#movie_player video')
    const title = firstText(document, YOUTUBE_TITLE_SELECTORS)
    if (page?.getAttribute('video-id') !== id || !video || video.readyState < 1 || video.ended || !title ||
        document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')) return { status: 'no-media' }
    const artist = firstText(document, YOUTUBE_CHANNEL_SELECTORS)
    const position = time(video.currentTime), duration = time(video.duration)
    return { status: 'song-detected', media: {
      title, ...(artist ? { artist } : {}), sourceSite: site, mediaIdentity: 'youtube:' + id,
      playbackState: video.paused ? 'paused' : 'playing',
      ...(Number.isFinite(video.playbackRate) && video.playbackRate > 0 && video.playbackRate <= 16 ? { playbackRate: video.playbackRate } : {}),
      // Background YouTube tabs commonly drop readyState to HAVE_CURRENT_DATA (2) while audio continues advancing.
      seeking: video.seeking, advancing: !video.paused && !video.seeking && video.readyState >= 2,
      ...(position !== undefined ? { position } : {}), ...(duration && duration > 0 ? { duration } : {}),
    } }
  }
  if (url.pathname.startsWith('/embed')) return { status: 'unsupported-page' }
  const widget = document.querySelector('[data-testid="now-playing-widget"]')
  const titleNode = widget?.querySelector('[data-testid="context-item-info-title"]') ??
    widget?.querySelector('a[data-testid="context-item-link"][href*="/track/"]')
  const title = clean(titleNode ?? null)
  const link = widget?.querySelector('a[href*="/track/"]')?.getAttribute('href')
  let id: string | undefined
  try { const track = new URL(link ?? '', url.origin); if (track.origin === url.origin) id = track.pathname.match(/^\/track\/([A-Za-z0-9]{22})$/)?.[1] } catch { /* unavailable */ }
  const control = document.querySelector('[data-testid="control-button-playpause"]')
  const label = control?.getAttribute('aria-label')?.trim().toLowerCase()
  // Do not infer state from decorative icons or localized text we do not recognize.
  if (!title || !id || (label !== 'play' && label !== 'pause')) return { status: 'no-media' }
  const artist = clean(widget?.querySelector('[data-testid="context-item-info-artist"]') ??
    widget?.querySelector('[data-testid="context-item-info-subtitles"] a[href*="/artist/"]') ?? null)
  const album = clean(widget?.querySelector('[data-testid="context-item-info-album"]') ?? null)
  const position = clock(clean(document.querySelector('[data-testid="playback-position"]')))
  const duration = clock(clean(document.querySelector('[data-testid="playback-duration"]')))
  return { status: 'song-detected', media: {
    title, ...(artist ? { artist } : {}), ...(album ? { album } : {}),
    playbackState: label === 'pause' ? 'playing' : 'paused', sourceSite: site, mediaIdentity: 'spotify:' + id,
    ...(position !== undefined ? { position } : {}), ...(duration && duration > 0 ? { duration } : {}),
  } }
}
