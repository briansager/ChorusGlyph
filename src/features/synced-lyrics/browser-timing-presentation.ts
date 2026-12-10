import { MAX_PLAYBACK_AGE_MS, MAX_PLAYBACK_FUTURE_MS, type PlaybackView } from '../../domain/now-playing/playback-clock'
import type { BrowserExtensionStatus } from '../../domain/now-playing/browser-extension-source'

type Availability = { canFollow: boolean; help: string; recovery?: 'connection' | 'connect' }

/** Read-only UI eligibility. Original sample time, not reply time, controls availability. */
export function browserFollowAvailability(timed: boolean, browser?: BrowserExtensionStatus, now = Date.now()): Availability {
  if (!timed) return { canFollow: false, help: 'Untimed lyrics cannot follow browser timing.' }
  if (!browser) return { canFollow: false, help: 'Choose Browser extension in Song connection to follow YouTube.', recovery: 'connection' }
  if (browser.status === 'not-installed' || browser.status === 'installed-disconnected') return { canFollow: false, help: 'Connect the extension to follow YouTube playback.', recovery: 'connect' }
  if (browser.status === 'selection-required') return { canFollow: false, help: 'Play only the intended YouTube tab, or close extra tabs to choose a source.', recovery: 'connection' }
  if (browser.status !== 'song-detected' || !browser.media) return { canFollow: false, help: 'Open a YouTube watch page and wait for playback data.', recovery: 'connection' }
  if (browser.media.sourceSite !== 'youtube') return { canFollow: false, help: 'Spotify timing is not supported. Use YouTube or manual timing.', recovery: 'connection' }
  const age = now - (browser.sample?.observedAt ?? NaN)
  if (!Number.isFinite(age) || age < -MAX_PLAYBACK_FUTURE_MS || age > MAX_PLAYBACK_AGE_MS) return { canFollow: false, help: 'Waiting for fresh YouTube playback data.' }
  const { position, seeking, playbackState, playbackRate, advancing } = browser.media
  if (position === undefined || !Number.isFinite(position) || position < 0) return { canFollow: false, help: 'Waiting for a usable playback position.' }
  if (seeking) return { canFollow: false, help: 'Seeking; waiting for a settled playback position.' }
  if (playbackState === 'playing' && (advancing !== true || playbackRate === undefined || !Number.isFinite(playbackRate) || playbackRate <= 0 || playbackRate > 16)) return { canFollow: false, help: 'Waiting for playback to be ready.' }
  return { canFollow: true, help: 'Detected song only. Check the lyric version before choosing Follow.' }
}

/** Do not describe an expired, unbound, or merely detected song as synchronized. */
export function browserTimingPresentation(timed: boolean, browser: BrowserExtensionStatus | undefined, view: PlaybackView | undefined, now = Date.now()) {
  const availability = browserFollowAvailability(timed, browser, now)
  if (!timed) return { ...availability, label: 'Manual timing · Unsynchronized lyrics' }
  if (view?.following) {
    if (view.status === 'Synced') return { ...availability, label: 'Following browser playback', help: '' }
    if (view.status === 'Paused') return { ...availability, label: 'Playback paused', help: '' }
    const help = view.status === 'Stale media data' ? 'Playback data expired. Waiting for a fresh sample.'
      : browser?.media?.seeking ? 'Seeking; waiting for a settled playback position.'
      : view.status === 'Timing unavailable' ? 'Playback is buffering or its timing is unavailable.' : 'Waiting for a usable playback position.'
    return { ...availability, label: 'Waiting for fresh playback data', help }
  }
  if (view && view.status !== 'Manual timing') {
    const disconnected = view.endReason === 'disconnected' && (browser?.status === 'installed-disconnected' || browser?.status === 'not-installed')
    return { ...availability, label: disconnected ? 'Browser disconnected' : 'Timing association ended', help: availability.canFollow ? 'Check the detected song and choose Follow again. Your lyrics are unchanged.' : availability.help }
  }
  return { ...availability, label: 'Manual timing' }
}
