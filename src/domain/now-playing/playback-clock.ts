import { browserMediaIdentity } from '../lyrics-candidates/browser-extension-candidate'
import type { LyricsDocument } from '../lyrics/lyrics-types'
import type { BrowserExtensionStatus } from './browser-extension-source'
import type { BrowserMedia, BrowserSample } from './browser-extension-protocol'

export const MAX_PLAYBACK_AGE_MS = 5000
export const MAX_PLAYBACK_FUTURE_MS = 500
export type PlaybackEndReason = 'disconnected' | 'media-unavailable' | 'media-changed' | 'document-changed'
export type SyncStatus = 'Synced' | 'Paused' | 'Waiting for position' | 'Timing unavailable' | 'Stale media data' | 'Manual timing'
export type PlaybackView = { status: SyncStatus; position?: number; following: boolean; notice?: string; endReason?: PlaybackEndReason }
export function hasTimedLyrics(document: LyricsDocument): boolean {
  return document.lines.length > 0 && document.lines.every(line => Number.isFinite(line.startTime) && line.startTime >= 0)
}
const identity = (media: BrowserMedia, sample: BrowserSample) => JSON.stringify([browserMediaIdentity(media), sample.session])
type Anchor = { media: BrowserMedia; sample: BrowserSample; received: number; wall: number; age: number }
/** Pure clock/binding state. No lyric loading, requests, storage or media control. */
export class BrowserPlaybackClock {
  private binding?: { document: LyricsDocument; identity: string; title: string }
  private anchor?: Anchor
  private highWater = -1
  private state: PlaybackView = { status: 'Manual timing', following: false }
  constructor(private readonly monotonic = () => performance.now(), private readonly wall = () => Date.now()) {}
  bind(document: LyricsDocument, status: BrowserExtensionStatus): boolean {
    if (!hasTimedLyrics(document) || status.status !== 'song-detected' || !status.media || status.media.sourceSite !== 'youtube' || !status.sample) return false
    this.binding = { document, identity: identity(status.media, status.sample), title: status.media.title }
    this.anchor = undefined; this.highWater = -1
    this.observe(status)
    return true
  }
  getAssociatedTitle(): string | undefined { return this.binding?.title }
  stop(notice?: string, endReason?: PlaybackEndReason) {
    this.binding = undefined; this.anchor = undefined; this.highWater = -1
    this.state = { status: notice ? 'Timing unavailable' : 'Manual timing', following: false, ...(notice ? { notice } : {}), ...(endReason ? { endReason } : {}) }
  }
  documentChanged(document: LyricsDocument) {
    if (this.binding && this.binding.document !== document) this.stop('These lyrics are not bound to the browser media. Choose Follow browser timing to associate them.', 'document-changed')
  }
  observe(status: BrowserExtensionStatus) {
    if (!this.binding) return
    const { media, sample } = status
    if (status.status !== 'song-detected' || !media || !sample) {
      this.stop('Browser timing disconnected or unavailable. Active lyrics are unchanged.', status.status === 'installed-disconnected' || status.status === 'not-installed' ? 'disconnected' : 'media-unavailable')
      return
    }
    if (identity(media, sample) !== this.binding.identity) {
      this.stop('New browser media has no bound lyric document. Active lyrics are unchanged.', 'media-changed')
      return
    }
    // A new worker reply containing the same cached sample must not reset its age.
    if (sample.revision <= this.highWater || (this.anchor && sample.observedAt < this.anchor.sample.observedAt)) return
    this.highWater = sample.revision
    this.anchor = { media: { ...media }, sample: { ...sample }, received: this.monotonic(), wall: this.wall(), age: this.wall() - sample.observedAt }
  }
  getView(): PlaybackView {
    if (!this.binding) return this.state
    const a = this.anchor
    if (!a) return { status: 'Waiting for position', following: true }
    const elapsed = this.monotonic() - a.received
    const age = a.age + elapsed
    if (a.age < -MAX_PLAYBACK_FUTURE_MS || elapsed < 0 || age > MAX_PLAYBACK_AGE_MS || Math.abs((this.wall() - a.wall) - elapsed) > 1000) {
      return { status: 'Stale media data', following: true }
    }
    if (a.media.position === undefined || !Number.isFinite(a.media.position) || a.media.position < 0) return { status: 'Waiting for position', following: true }
    if (a.media.seeking) return { status: 'Waiting for position', following: true }
    const moving = a.media.playbackState === 'playing' && a.media.advancing === true && a.media.playbackRate !== undefined && Number.isFinite(a.media.playbackRate) && a.media.playbackRate > 0 && a.media.playbackRate <= 16
    const position = a.media.position + (moving ? Math.max(0, age) / 1000 * a.media.playbackRate! : 0)
    const bounded = Math.max(0, a.media.duration !== undefined ? Math.min(position, a.media.duration) : position)
    if (a.media.playbackState === 'paused') return { status: 'Paused', position: bounded, following: true }
    // Unknown UI rate/buffering state (e.g. Spotify) stays sample-based, never invented.
    if (!moving) return { status: 'Timing unavailable', position: bounded, following: true }
    return { status: 'Synced', position: bounded, following: true }
  }
}
