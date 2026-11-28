import { describe, expect, it } from 'vitest'
import { APP_ORIGINS, isAppOrigin, mediaSite, validBrowserMedia, validMediaPacket, validBridgeRequest, validBridgeResponse } from '../domain/now-playing/browser-extension-protocol'
import { fakeWindow, mediaPacket, reply, youtubePlaying } from './browser-extension-fixtures'
describe('browser extension trust boundaries', () => {
  it('allowlists exact app/media origins, not lookalikes, previews, arbitrary ports or local APIs', () => {
    for (const origin of APP_ORIGINS) expect(isAppOrigin(origin)).toBe(true)
    for (const origin of ['https://chorus-glyph.vercel.app.evil.test','http://localhost:38471','http://localhost:9999','https://other.vercel.app']) expect(isAppOrigin(origin)).toBe(false)
    expect(mediaSite('https://www.youtube.com/watch?v=ignored')).toBe('youtube')
    expect(mediaSite('https://www.youtube.com.evil.test')).toBeUndefined()
    expect(mediaSite('https://open.spotify.com')).toBe('spotify')
    expect(mediaSite('file:///private')).toBeUndefined()
  })
  it('accepts metadata only, including a missing artist', () => {
    expect(validBrowserMedia(youtubePlaying)).toBe(true)
    expect(validBrowserMedia({ ...youtubePlaying, artist: undefined })).toBe(true)
    for (const key of ['lyrics','audio','cookie','token','url','pageContents']) expect(validBrowserMedia({ ...youtubePlaying, [key]: 'not allowed' })).toBe(false)
    expect(validBrowserMedia({ ...youtubePlaying, title: '<script>text only</script>' })).toBe(true)
    expect(validBrowserMedia({ ...youtubePlaying, title: 'x'.repeat(301) })).toBe(false)
    expect(validBrowserMedia({ ...youtubePlaying, position: NaN })).toBe(false)
  })
  it('rejects stale/future packets and non-monotonic-shaped revisions', () => {
    const now = Date.now()
    expect(validMediaPacket(mediaPacket(youtubePlaying), now)).toBe(true)
    expect(validMediaPacket(mediaPacket(youtubePlaying, { observedAt: now - 16000 }), now)).toBe(false)
    expect(validMediaPacket(mediaPacket(youtubePlaying, { observedAt: now + 6000 }), now)).toBe(false)
    expect(validMediaPacket(mediaPacket(youtubePlaying, { revision: -1 }), now)).toBe(false)
    expect(validMediaPacket(mediaPacket(undefined, { media: youtubePlaying }), now)).toBe(false)
  })
  it('rejects page commands, extra fields and bad protocol versions', () => {
    const request = { channel: 'chorusglyph.browser.now-playing', version: 2, direction: 'to-extension', type: 'snapshot', requestId: 'request-1' }
    expect(validBridgeRequest(request)).toBe(true)
    expect(validBridgeRequest({ ...request, url: 'https://example.test' })).toBe(false)
    expect(validBridgeRequest({ ...request, type: 'load-lyrics' })).toBe(false)
    expect(validBridgeRequest({ ...request, version: 3 })).toBe(false)
    const window = fakeWindow()
    window.raw.postMessage(request)
    expect(validBridgeResponse(reply(window.lastRequest()), Date.now())).toBe(true)
    expect(validBridgeResponse({ ...reply(window.lastRequest()), token: 'not allowed' }, Date.now())).toBe(false)
  })
  it('requires original sample provenance for timing and rejects stale/invalid or extra sample fields', () => {
    const win = fakeWindow(); win.raw.postMessage({ requestId: 'request' })
    const valid = reply(win.lastRequest()), now = Date.now()
    expect(validBridgeResponse(valid, now)).toBe(true)
    for (const sample of [undefined, { ...valid.sample, revision: -1 }, { ...valid.sample, observedAt: now - 16000 }, { ...valid.sample, url: 'not allowed' }]) {
      expect(validBridgeResponse({ ...valid, sample }, now)).toBe(false)
    }
    expect(validBrowserMedia({ ...youtubePlaying, position: undefined, duration: undefined })).toBe(true)
    expect(validBrowserMedia({ ...youtubePlaying, playbackRate: Infinity })).toBe(false)
  })

})
