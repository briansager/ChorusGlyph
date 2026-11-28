import { describe, expect, it } from 'vitest'
import { browserMediaIdentity, createBrowserExtensionCandidate } from '../domain/lyrics-candidates/browser-extension-candidate'
import { youtubePlaying, youtubePaused, positionOnly, changedSong, spotifyPlaying } from './browser-extension-fixtures'
describe('browser metadata candidates', () => {
  it('ignores position and playback-only updates when identifying songs', () => {
    expect(browserMediaIdentity(youtubePlaying)).toBe(browserMediaIdentity(positionOnly))
    expect(browserMediaIdentity(youtubePlaying)).toBe(browserMediaIdentity(youtubePaused))
    expect(browserMediaIdentity(youtubePlaying)).not.toBe(browserMediaIdentity(changedSong))
  })
  it('preserves original display text and accurate provenance without a match confidence', () => {
    const candidate = createBrowserExtensionCandidate({ ...youtubePlaying, title: 'My Original — Title' }, 1)
    expect(candidate).toMatchObject({ title: 'My Original — Title', sourceName: 'Browser extension', sourceIdentifier: 'YouTube', duration: 120, requiresConfirmation: true, requiresImport: true, createdAt: 1 })
    expect(candidate.matchScore).toBeUndefined()
    expect(candidate.matchingReasons[0]).toContain('channel may differ')
    expect(createBrowserExtensionCandidate(spotifyPlaying).sourceIdentifier).toBe('Spotify Web')
    expect(createBrowserExtensionCandidate({ ...youtubePlaying, artist: undefined }).artist).toBeUndefined()
  })
})
