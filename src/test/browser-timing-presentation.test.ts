import { describe, expect, it } from 'vitest'
import { browserFollowAvailability, browserTimingPresentation } from '../features/synced-lyrics/browser-timing-presentation'
import type { BrowserExtensionStatus } from '../domain/now-playing/browser-extension-source'
import { youtubePlaying } from './browser-extension-fixtures'
const now = 10000
const fresh: BrowserExtensionStatus = { status: 'song-detected', media: youtubePlaying, sample: { session: 'fixture', revision: 1, observedAt: now } }

describe('browser timing presentation', () => {
  it('offers only fresh usable YouTube data and accepts a paused sample without an advancing rate', () => {
    expect(browserFollowAvailability(true, fresh, now).canFollow).toBe(true)
    expect(browserFollowAvailability(true, { ...fresh, media: { ...youtubePlaying, playbackState: 'paused', playbackRate: undefined, advancing: false } }, now).canFollow).toBe(true)
    for (const observedAt of [now - 5001, now + 501, NaN, Infinity]) expect(browserFollowAvailability(true, { ...fresh, sample: { ...fresh.sample!, observedAt } }, now).canFollow).toBe(false)
    expect(browserFollowAvailability(true, { ...fresh, sample: undefined }, now).canFollow).toBe(false)
    for (const position of [undefined, -1, NaN, Infinity]) expect(browserFollowAvailability(true, { ...fresh, media: { ...youtubePlaying, position } }, now).canFollow).toBe(false)
    for (const changes of [{ seeking: true }, { advancing: false }, { playbackRate: undefined }, { playbackRate: 0 }, { playbackRate: NaN }]) expect(browserFollowAvailability(true, { ...fresh, media: { ...youtubePlaying, ...changes } }, now).canFollow).toBe(false)
  })
  it('explains unsupported, unselected, disconnected and untimed actions without claiming a lyric match', () => {
    expect(browserFollowAvailability(false, fresh, now).help).toContain('Untimed')
    expect(browserFollowAvailability(true, undefined, now)).toMatchObject({ canFollow: false, recovery: 'connection' })
    for (const status of ['not-installed', 'installed-disconnected'] as const) expect(browserFollowAvailability(true, { status }, now)).toMatchObject({ canFollow: false, recovery: 'connect' })
    for (const status of ['no-media', 'unsupported-page'] as const) expect(browserFollowAvailability(true, { status }, now).canFollow).toBe(false)
    expect(browserFollowAvailability(true, { ...fresh, media: { ...youtubePlaying, sourceSite: 'spotify' } }, now)).toMatchObject({ canFollow: false, help: expect.stringContaining('Spotify timing is not supported') })
    expect(browserFollowAvailability(true, fresh, now).help).toContain('Detected song only')
  })
  it('explains multi-tab ambiguity beside the lyrics and never enables Follow for it', () => {
    const status = browserTimingPresentation(true, { status: 'selection-required' }, { status: 'Manual timing', following: false }, now)
    expect(status).toMatchObject({ label: 'Manual timing', canFollow: false, recovery: 'connection' })
    expect(status.help).toContain('Play only the intended YouTube tab')
  })
  it.each([
    ['Synced', 'Following browser playback'], ['Paused', 'Playback paused'],
    ['Waiting for position', 'Waiting for fresh playback data'], ['Stale media data', 'Waiting for fresh playback data'],
    ['Timing unavailable', 'Waiting for fresh playback data'],
  ] as const)('describes the actual bound %s state', (status, label) => {
    expect(browserTimingPresentation(true, fresh, { status, following: true }, now).label).toBe(label)
  })
  it('distinguishes disconnection from reconnection without implying that an ended association resumed', () => {
    const ended = { status: 'Timing unavailable' as const, following: false, endReason: 'disconnected' as const }
    expect(browserTimingPresentation(true, { status: 'installed-disconnected' }, ended, now).label).toBe('Browser disconnected')
    expect(browserTimingPresentation(true, fresh, ended, now).label).toBe('Timing association ended')
    expect(browserTimingPresentation(true, fresh, { ...ended, endReason: 'document-changed' }, now).label).toBe('Timing association ended')
    expect(browserTimingPresentation(true, fresh, { status: 'Manual timing', following: false }, now).label).toBe('Manual timing')
    expect(browserTimingPresentation(false, fresh, { status: 'Synced', following: true }, now).label).toBe('Manual timing · Unsynchronized lyrics')
  })
})
