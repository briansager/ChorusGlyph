export const EXTENSION_CHANNEL = 'chorusglyph.browser.now-playing'
export const EXTENSION_VERSION = 2
export const APP_ORIGINS = [
  'https://chorus-glyph.vercel.app',
  'https://ais-dev-t6kkxbok6abv3fjobealwi-420677053439.asia-northeast1.run.app',
  'https://ais-pre-t6kkxbok6abv3fjobealwi-420677053439.asia-northeast1.run.app',
  'http://localhost:3000', 'http://127.0.0.1:3000',
  'http://localhost:5173', 'http://127.0.0.1:5173',
  'http://localhost:4173', 'http://127.0.0.1:4173',
] as const
export const MEDIA_ORIGINS = ['https://www.youtube.com', 'https://open.spotify.com'] as const
export const MEDIA_PATTERNS = MEDIA_ORIGINS.map((origin) => origin + '/*')
export const MAX_METADATA_AGE_MS = 15_000

export type BrowserMedia = {
  title: string
  artist?: string
  album?: string
  playbackState: 'playing' | 'paused'
  playbackRate?: number
  seeking?: boolean
  advancing?: boolean
  position?: number
  duration?: number
  sourceSite: 'youtube' | 'spotify'
  mediaIdentity: string
}
export type MediaStatus = 'song-detected' | 'no-media' | 'unsupported-page'
export type ExtensionStatus = MediaStatus | 'not-installed' | 'installed-disconnected' | 'selection-required'
export type MediaPacket = {
  type: 'media-update'
  version: 2
  session: string
  revision: number
  observedAt: number
  status: MediaStatus
  media?: BrowserMedia
}
export type BridgeRequest = {
  channel: typeof EXTENSION_CHANNEL
  version: 2
  direction: 'to-extension'
  type: 'probe' | 'snapshot'
  requestId: string
  session?: string
}
export type BrowserSample = Pick<MediaPacket, 'session' | 'revision' | 'observedAt'>
export type BridgeResponse = {
  channel: typeof EXTENSION_CHANNEL
  version: 2
  direction: 'to-page'
  requestId: string
  workerSession: string
  revision: number
  observedAt: number
  sample?: BrowserSample
  status: Exclude<ExtensionStatus, 'not-installed'>
  media?: BrowserMedia
}
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
export const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).every((key) => keys.includes(key))
export function originOf(url: string): string | undefined { try { return new URL(url).origin } catch { return undefined } }
export const isAppOrigin = (origin: string) => (APP_ORIGINS as readonly string[]).includes(origin)
export function mediaSite(url: string): BrowserMedia['sourceSite'] | undefined {
  const origin = originOf(url)
  return origin === MEDIA_ORIGINS[0] ? 'youtube' : origin === MEDIA_ORIGINS[1] ? 'spotify' : undefined
}
export function youtubeMediaIdentity(href: string): string | undefined {
  try {
    const url = new URL(href), id = url.searchParams.get('v')
    return mediaSite(href) === 'youtube' && url.pathname === '/watch' && id && /^[A-Za-z0-9_-]{11}$/.test(id) ? 'youtube:' + id : undefined
  } catch { return undefined }
}
const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 300 && !/[\u0000-\u001f\u007f]/u.test(value)
const identifier = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,160}$/.test(value)
export const validSourceSession = identifier
const counter = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0
const seconds = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 86_400
export const fresh = (value: unknown, now: number) => typeof value === 'number' && Number.isFinite(value) && value <= now + 5000 && value >= now - MAX_METADATA_AGE_MS
export function validBrowserMedia(value: unknown): value is BrowserMedia {
  return isRecord(value) && onlyKeys(value, ['title','artist','album','playbackState','position','duration','sourceSite','mediaIdentity','playbackRate','seeking','advancing']) &&
    text(value.title) && (value.artist === undefined || text(value.artist)) && (value.album === undefined || text(value.album)) &&
    ['playing','paused'].includes(String(value.playbackState)) && ['youtube','spotify'].includes(String(value.sourceSite)) &&
    (value.playbackRate === undefined || (typeof value.playbackRate === 'number' && Number.isFinite(value.playbackRate) && value.playbackRate > 0 && value.playbackRate <= 16)) &&
    (value.seeking === undefined || typeof value.seeking === 'boolean') && (value.advancing === undefined || typeof value.advancing === 'boolean') &&
    identifier(value.mediaIdentity) && (value.position === undefined || seconds(value.position)) &&
    (value.duration === undefined || (seconds(value.duration) && Number(value.duration) > 0))
}
export function validMediaPacket(value: unknown, now: number): value is MediaPacket {
  return isRecord(value) && onlyKeys(value, ['type','version','session','revision','observedAt','status','media']) &&
    value.type === 'media-update' && value.version === EXTENSION_VERSION && identifier(value.session) &&
    counter(value.revision) && fresh(value.observedAt, now) &&
    ['song-detected','no-media','unsupported-page'].includes(String(value.status)) &&
    (value.status === 'song-detected' ? validBrowserMedia(value.media) : value.media === undefined)
}
export function validBridgeRequest(value: unknown): value is BridgeRequest {
  return isRecord(value) && onlyKeys(value, ['channel','version','direction','type','requestId','session']) &&
    value.channel === EXTENSION_CHANNEL && value.version === EXTENSION_VERSION && value.direction === 'to-extension' &&
    ['probe','snapshot'].includes(String(value.type)) && identifier(value.requestId) &&
    (value.session === undefined || (value.type === 'snapshot' && identifier(value.session)))
}
export function validBridgeResponse(value: unknown, now: number): value is BridgeResponse {
  return isRecord(value) && onlyKeys(value, ['channel','version','direction','requestId','workerSession','revision','observedAt','status','media','sample']) &&
    value.channel === EXTENSION_CHANNEL && value.version === EXTENSION_VERSION && value.direction === 'to-page' &&
    identifier(value.requestId) && identifier(value.workerSession) && counter(value.revision) && fresh(value.observedAt, now) &&
    ['installed-disconnected','song-detected','no-media','unsupported-page','selection-required'].includes(String(value.status)) &&
    (value.status === 'song-detected' ? validBrowserMedia(value.media) && isRecord(value.sample) &&
      onlyKeys(value.sample, ['session','revision','observedAt']) && identifier(value.sample.session) && counter(value.sample.revision) &&
      fresh(value.sample.observedAt, now) : value.media === undefined && value.sample === undefined)
}
