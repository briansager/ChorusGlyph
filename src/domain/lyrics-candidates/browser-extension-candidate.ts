import type { BrowserMedia } from '../now-playing/browser-extension-protocol'
import type { LyricCandidate } from './lyric-candidate-types'
import { normalizeMetadata } from './metadata-normalization'
export function browserMediaIdentity(media: BrowserMedia): string {
  return JSON.stringify([media.sourceSite, media.mediaIdentity,
    normalizeMetadata(media.title).comparison, normalizeMetadata(media.artist).comparison, normalizeMetadata(media.album).comparison])
}
export function createBrowserExtensionCandidate(media: BrowserMedia, now = Date.now()): LyricCandidate {
  const title = normalizeMetadata(media.title), artist = normalizeMetadata(media.artist), album = normalizeMetadata(media.album)
  return {
    id: 'browser:' + browserMediaIdentity(media),
    title: media.title, ...(media.artist ? { artist: media.artist } : {}), ...(media.album ? { album: media.album } : {}),
    ...(media.duration ? { duration: media.duration } : {}),
    sourceName: 'Browser extension', sourceIdentifier: media.sourceSite === 'youtube' ? 'YouTube' : 'Spotify Web',
    matchingReasons: [media.sourceSite === 'youtube' ? 'YouTube title and channel metadata; the channel may differ from the performing artist.' : 'Metadata read from the Spotify Web player UI.',
      'Browser metadata only; this is not a verified lyric match.'],
    kind: 'local', status: 'suggested', requiresConfirmation: true, requiresImport: true, createdAt: now,
    normalizedTitle: title.base.toLowerCase(), normalizedArtist: artist.base.toLowerCase(), normalizedAlbum: album.base.toLowerCase(),
  }
}
