import { describe, expect, it } from 'vitest'
import { readMedia } from '../../extension/src/media-readers'
import { youtubeDocument, youtubeUrl, youtubePlaying, youtubePaused, spotifyHtml, spotifyPlaying } from './browser-extension-fixtures'
describe('supported media page readers', () => {
  it('reads playing and paused YouTube watch fixtures without splitting video titles into invented artist names', () => {
    expect(readMedia(youtubeDocument(), youtubeUrl)).toEqual({ status: 'song-detected', media: youtubePlaying })
    expect(readMedia(youtubeDocument(true), youtubeUrl)).toEqual({ status: 'song-detected', media: youtubePaused })
  })
  it('allows a missing channel and refuses navigation mismatches, ads, and missing player UI', () => {
    const doc = youtubeDocument()
    doc.querySelector('#owner')!.remove()
    expect(readMedia(doc, youtubeUrl).media?.artist).toBeUndefined()
    expect(readMedia(doc, youtubeUrl.replace('DemoVideo01','DemoVideo02')).status).toBe('no-media')
    doc.querySelector('#movie_player')!.classList.add('ad-showing')
    expect(readMedia(doc, youtubeUrl).status).toBe('no-media')
    expect(readMedia(document.implementation.createHTMLDocument(), youtubeUrl).status).toBe('no-media')
  })
  it('reads only Spotify player UI and returns unavailable for changed/unrecognized control labels', () => {
    const doc = document.implementation.createHTMLDocument()
    doc.body.innerHTML = spotifyHtml
    Object.defineProperty(doc, 'cookie', { get: () => { throw Error('Reader must not access cookies') } })
    expect(readMedia(doc, 'https://open.spotify.com/')).toEqual({ status: 'song-detected', media: spotifyPlaying })
    doc.querySelector('button')!.setAttribute('aria-label','Play')
    expect(readMedia(doc, 'https://open.spotify.com/').media?.playbackState).toBe('paused')
    doc.querySelector('button')!.setAttribute('aria-label','Unrecognized localized control')
    expect(readMedia(doc, 'https://open.spotify.com/').status).toBe('no-media')
  })
  it('does not invent unknown Spotify time/artist/album values or accept foreign track links', () => {
    const doc = document.implementation.createHTMLDocument()
    doc.body.innerHTML = spotifyHtml
    for (const selector of ['[data-testid="context-item-info-artist"]','[data-testid="context-item-info-album"]','[data-testid="playback-position"]']) doc.querySelector(selector)!.remove()
    doc.querySelector('[data-testid="playback-duration"]')!.textContent = '--:--'
    const media = readMedia(doc, 'https://open.spotify.com/').media!
    expect(media.artist).toBeUndefined()
    expect(media.album).toBeUndefined()
    expect(media.duration).toBeUndefined()
    expect(media.position).toBeUndefined()
    doc.querySelector('a')!.setAttribute('href','https://other.test/track/Abcdefghijklmnopqrstuv')
    expect(readMedia(doc, 'https://open.spotify.com/').status).toBe('no-media')
  })
  it('does not inspect arbitrary pages and explicitly excludes Shorts and embedded players', () => {
    expect(readMedia({} as Document, 'https://unsupported.test/private?secret=not-read')).toEqual({ status: 'unsupported-page' })
    expect(readMedia({} as Document, 'https://www.youtube.com/shorts/DemoVideo01').status).toBe('unsupported-page')
    expect(readMedia({} as Document, 'https://open.spotify.com/embed/track/fixture').status).toBe('unsupported-page')
  })
  it('reads native playback rate and suspends advancing while a YouTube video is seeking', () => {
    const doc = youtubeDocument(), video = doc.querySelector('video')!
    Object.defineProperty(video, 'playbackRate', { value: 1.5 })
    Object.defineProperty(video, 'seeking', { value: true })
    expect(readMedia(doc, youtubeUrl).media).toMatchObject({ playbackRate: 1.5, seeking: true, advancing: false })
  })
  it('reads modern YouTube ytd-watch-grid markup with direct h1 titles and #upload-info channel links', () => {
    const doc = document.implementation.createHTMLDocument()
    doc.body.innerHTML = '<ytd-watch-flexy></ytd-watch-flexy><ytd-watch-grid video-id="DemoVideo01"><ytd-watch-metadata><h1>Modern Grid Track</h1><div id="upload-info"><ytd-channel-name><a>Grid Channel</a></ytd-channel-name></div></ytd-watch-metadata><div id="movie_player"><video></video></div></ytd-watch-grid>'
    Object.defineProperties(doc.querySelector('video')!, {
      paused: { value: false }, ended: { value: false }, readyState: { value: 4 },
      currentTime: { value: 18 }, duration: { value: 210 },
    })
    expect(readMedia(doc, youtubeUrl)).toEqual({
      status: 'song-detected',
      media: {
        title: 'Modern Grid Track', artist: 'Grid Channel', playbackState: 'playing',
        position: 18, duration: 210, playbackRate: 1, seeking: false, advancing: true,
        sourceSite: 'youtube', mediaIdentity: 'youtube:DemoVideo01',
      },
    })
  })
  it('prefers .html5-main-video over earlier video elements, keeps advancing at readyState 2 in background tabs, and ignores ad-interrupting', () => {
    const doc = youtubeDocument()
    const player = doc.querySelector('#movie_player')!
    player.innerHTML = ''
    const decoyVideo = doc.createElement('video')
    Object.defineProperties(decoyVideo, {
      paused: { value: true }, ended: { value: false }, readyState: { value: 4 },
      currentTime: { value: 0 }, duration: { value: 15 },
    })
    const mainVideo = doc.createElement('video')
    mainVideo.classList.add('html5-main-video')
    Object.defineProperties(mainVideo, {
      paused: { value: false }, ended: { value: false }, readyState: { value: 2 },
      currentTime: { value: 64.5 }, duration: { value: 240 },
    })
    player.append(decoyVideo, mainVideo)
    expect(readMedia(doc, youtubeUrl).media).toMatchObject({
      playbackState: 'playing', position: 64.5, duration: 240, advancing: true,
    })
    player.classList.add('ad-interrupting')
    expect(readMedia(doc, youtubeUrl).status).toBe('no-media')
  })

})
