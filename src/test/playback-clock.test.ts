import { describe, expect, it } from 'vitest'
import { BrowserPlaybackClock, MAX_PLAYBACK_AGE_MS } from '../domain/now-playing/playback-clock'
import type { BrowserExtensionStatus } from '../domain/now-playing/browser-extension-source'
import type { BrowserMedia } from '../domain/now-playing/browser-extension-protocol'
import { youtubePlaying, changedSong } from './browser-extension-fixtures'
import type { LyricsDocument } from '../domain/lyrics/lyrics-types'
const document: LyricsDocument = { sourceId: 'paste-text', lines: [{ id: 'a', text: 'Original', startTime: 0 }] }
function setup() {
  let now = 0
  const clock = new BrowserPlaybackClock(() => now, () => 100000 + now)
  const snapshot = (media: BrowserMedia = youtubePlaying, revision = 1, observedAt = 100000 + now): BrowserExtensionStatus => ({ status: 'song-detected', media, sample: { session: 'tab-one', revision, observedAt } })
  return { clock, snapshot, advance: (delta: number) => { now += delta } }
}
describe('browser playback clock', () => {
  it('stays manual until explicitly bound and interpolates from an authoritative playing position', () => {
    const { clock, snapshot, advance } = setup()
    clock.observe(snapshot()); expect(clock.getView()).toEqual({ status: 'Manual timing', following: false })
    expect(clock.bind(document, snapshot())).toBe(true)
    expect(clock.getView()).toMatchObject({ status: 'Synced', position: 12, following: true })
    advance(1250); expect(clock.getView().position).toBe(13.25)
  })
  it('includes bounded sample age and actual playback rate', () => {
    const { clock, snapshot, advance } = setup()
    clock.bind(document, snapshot({ ...youtubePlaying, playbackRate: 2 }, 1, 99500))
    expect(clock.getView().position).toBe(13)
    advance(500); expect(clock.getView().position).toBe(14)
  })
  it('reanchors immediately on both forward and backward seeks without rendering the old position', () => {
    const { clock, snapshot, advance } = setup(); clock.bind(document, snapshot())
    advance(500); clock.observe(snapshot({ ...youtubePlaying, position: 60 }, 2))
    expect(clock.getView().position).toBe(60)
    clock.observe(snapshot({ ...youtubePlaying, seeking: true, position: 3 }, 3))
    expect(clock.getView()).toMatchObject({ status: 'Waiting for position' })
    expect(clock.getView().position).toBeUndefined()
    clock.observe(snapshot({ ...youtubePlaying, position: 3 }, 4))
    expect(clock.getView().position).toBe(3)
  })
  it('pauses without advancement and resumes only from a new snapshot', () => {
    const { clock, snapshot, advance } = setup(); clock.bind(document, snapshot())
    clock.observe(snapshot({ ...youtubePlaying, playbackState: 'paused', advancing: false, position: 14 }, 2))
    advance(1000); expect(clock.getView()).toMatchObject({ status: 'Paused', position: 14 })
    clock.observe(snapshot({ ...youtubePlaying, position: 14 }, 3)); advance(500)
    expect(clock.getView()).toMatchObject({ status: 'Synced', position: 14.5 })
  })
  it('expires snapshots and does not restart freshness for a cached sample', () => {
    const { clock, snapshot, advance } = setup(); const first = snapshot()
    clock.bind(document, first); advance(4000); clock.observe(first); advance(1001)
    expect(clock.getView()).toEqual({ status: 'Stale media data', following: true })
    clock.observe(snapshot(youtubePlaying, 2)); expect(clock.getView().status).toBe('Synced')
  })
  it('handles missing position separately from zero and allows a missing duration', () => {
    const { clock, snapshot } = setup(); clock.bind(document, snapshot({ ...youtubePlaying, position: undefined }))
    expect(clock.getView()).toEqual({ status: 'Waiting for position', following: true })
    clock.observe(snapshot({ ...youtubePlaying, position: 0, duration: undefined }, 2))
    expect(clock.getView()).toMatchObject({ status: 'Synced', position: 0 })
  })
  it.each(['installed-disconnected', 'not-installed', 'no-media'] as const)('stops on %s and never silently rebinds', status => {
    const { clock, snapshot } = setup(); clock.bind(document, snapshot()); clock.observe({ status })
    expect(clock.getView()).toMatchObject({ status: 'Timing unavailable', following: false })
    clock.observe(snapshot(youtubePlaying, 2)); expect(clock.getView().following).toBe(false)
  })
  it('unbinds song/document changes while preserving the active document', () => {
    const { clock, snapshot } = setup(); clock.bind(document, snapshot()); clock.observe(snapshot(changedSong, 2))
    expect(clock.getView().notice).toContain('no bound lyric document')
    clock.bind(document, snapshot()); clock.documentChanged({ ...document })
    expect(clock.getView().following).toBe(false)
    expect(document.lines[0].text).toBe('Original')
  })
  it('distinguishes two documents playing the same song and preserves Manual fallback', () => {
    const { clock, snapshot } = setup(); clock.bind(document, snapshot())
    clock.observe({ ...snapshot(), sample: { session: 'other-tab', revision: 1, observedAt: 100000 } })
    expect(clock.getView().following).toBe(false)
    clock.stop(); expect(clock.getView()).toEqual({ status: 'Manual timing', following: false })
  })
  it('does not fabricate timing for untimed lyrics, unknown rate, buffering or future samples', () => {
    const { clock, snapshot } = setup()
    expect(clock.bind({ ...document, lines: [] }, snapshot())).toBe(false)
    clock.bind(document, snapshot({ ...youtubePlaying, playbackRate: undefined })); expect(clock.getView().status).toBe('Timing unavailable')
    clock.bind(document, snapshot({ ...youtubePlaying, advancing: false })); expect(clock.getView().status).toBe('Timing unavailable')
    clock.bind(document, snapshot(youtubePlaying, 1, 100501)); expect(clock.getView().status).toBe('Stale media data')
  })
  it('clamps known duration and ignores older sample revisions', () => {
    const { clock, snapshot, advance } = setup(); clock.bind(document, snapshot({ ...youtubePlaying, position: 119 }))
    advance(2000); expect(clock.getView().position).toBe(120)
    clock.observe(snapshot({ ...youtubePlaying, position: 2 }, 0)); expect(clock.getView().position).toBe(120)
    advance(MAX_PLAYBACK_AGE_MS); expect(clock.getView().position).toBeUndefined()
  })
  it('stops when title metadata changes even if a page media ID is reused', () => {
    const { clock, snapshot } = setup(); clock.bind(document, snapshot())
    clock.observe(snapshot({ ...youtubePlaying, title: 'Changed stream title' }, 2))
    expect(clock.getView().following).toBe(false)
  })

  it('exposes only the associated YouTube title and clears it with an explicit end reason', () => {
    const { clock, snapshot } = setup()
    expect(clock.getAssociatedTitle()).toBeUndefined()
    clock.bind(document, snapshot()); expect(clock.getAssociatedTitle()).toBe(youtubePlaying.title)
    clock.observe(snapshot(changedSong, 2))
    expect(clock.getAssociatedTitle()).toBeUndefined()
    expect(clock.getView().endReason).toBe('media-changed')
    clock.observe(snapshot(youtubePlaying, 3)); expect(clock.getView().following).toBe(false)
    clock.bind(document, snapshot(youtubePlaying, 4)); clock.documentChanged({ ...document })
    expect(clock.getView().endReason).toBe('document-changed')
    clock.observe(snapshot(youtubePlaying, 5)); expect(clock.getView().following).toBe(false)
    clock.bind(document, snapshot(youtubePlaying, 6)); clock.observe({ status: 'installed-disconnected' })
    expect(clock.getView().endReason).toBe('disconnected'); expect(clock.getAssociatedTitle()).toBeUndefined()
    clock.stop(); expect(clock.getView()).toEqual({ status: 'Manual timing', following: false })
  })
  it('rejects Spotify timing even if an input claims a usable position, rate and readiness', () => {
    const { clock, snapshot } = setup()
    expect(clock.bind(document, snapshot({ ...youtubePlaying, sourceSite: 'spotify', mediaIdentity: 'spotify:fixture' }))).toBe(false)
    expect(clock.getView()).toEqual({ status: 'Manual timing', following: false })
    expect(clock.getAssociatedTitle()).toBeUndefined()
  })
  it('reanchors supported rate changes and suspends interpolation during buffering', () => {
    const { clock, snapshot, advance } = setup()
    clock.bind(document, snapshot({ ...youtubePlaying, position: 0 }))
    advance(500); expect(clock.getView().position).toBe(0.5)
    clock.observe(snapshot({ ...youtubePlaying, position: 1, playbackRate: 2 }, 2))
    advance(500); expect(clock.getView().position).toBe(2)
    clock.observe(snapshot({ ...youtubePlaying, position: 2, advancing: false }, 3))
    advance(1000); expect(clock.getView()).toMatchObject({ status: 'Timing unavailable', position: 2 })
    clock.observe(snapshot({ ...youtubePlaying, position: 2, playbackRate: 0.5 }, 4))
    advance(1000); expect(clock.getView()).toMatchObject({ status: 'Synced', position: 2.5 })
  })

})
