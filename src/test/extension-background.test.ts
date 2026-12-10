import { describe, expect, it, vi } from 'vitest'
import { createBackground, installBackground } from '../../extension/src/background-core'
import { installChorusBridge } from '../../extension/src/chorus-bridge'
import { BrowserExtensionSource } from '../domain/now-playing/browser-extension-source'
import { APP_ORIGIN, fakeChrome, fakeWindow, mediaPacket, youtubePlaying, positionOnly, changedSong, youtubeUrl } from './browser-extension-fixtures'
function configured() {
  const api = fakeChrome()
  api.tabs.query.mockImplementation(async (query) => query.url ? [{ id: 1, url: youtubeUrl }] : [{ id: 99, url: APP_ORIGIN, active: true }])
  api.tabs.sendMessage.mockImplementation(async () => mediaPacket(youtubePlaying))
  return api
}
describe('extension background service worker', () => {
  it('queries/samples only allowlisted media and returns metadata without network or storage', async () => {
    const api = configured(), background = createBackground(api)
    const snapshot = await background.snapshot()
    expect(snapshot).toMatchObject({ status: 'song-detected', media: youtubePlaying })
    expect(api.tabs.query.mock.calls[0][0]).toEqual({ url: ['https://www.youtube.com/*','https://open.spotify.com/*'] })
    expect(api.tabs.sendMessage).toHaveBeenCalledExactlyOnceWith(1, { type: 'sample', version: 2 }, { frameId: 0 })
  })
  it('rejects sender spoofing, subframes, unexpected commands and disallowed app origins', () => {
    const api = configured(), bg = createBackground(api), respond = vi.fn()
    const sender = { id: api.runtime.id, frameId: 0, tab: { id: 99 }, url: APP_ORIGIN }
    for (const change of [{ id: 'other-extension' }, { frameId: 1 }, { url: 'https://evil.test' }]) bg.onMessage({ type: 'snapshot', version: 2 }, { ...sender, ...change }, respond)
    bg.onMessage({ type: 'snapshot', version: 2, url: 'http://127.0.0.1:38471' }, sender, respond)
    expect(respond).not.toHaveBeenCalled()
    expect(api.tabs.query).not.toHaveBeenCalled()
    bg.onMessage({ type: 'probe', version: 2 }, sender, respond)
    expect(respond).toHaveBeenCalledWith(expect.objectContaining({ status: 'installed-disconnected' }))
    expect(api.tabs.query).not.toHaveBeenCalled()
  })
  it('supports async snapshot responses only for approved ChorusGlyph content scripts', async () => {
    const api = configured(), bg = createBackground(api), respond = vi.fn()
    expect(bg.onMessage({ type: 'snapshot', version: 2 }, { id: api.runtime.id, frameId: 0, tab: { id: 99 }, url: APP_ORIGIN }, respond)).toBe(true)
    await vi.waitFor(() => expect(respond).toHaveBeenCalledWith(expect.objectContaining({ status: 'song-detected' })))
  })
  it('rejects old revisions and stale metadata, while requiring a new media instance after SPA navigation', () => {
    const api = configured(), bg = createBackground(api), tab = { id: 1, url: youtubeUrl }
    expect(bg.accept(mediaPacket(youtubePlaying), tab)).toBe(true)
    expect(bg.accept(mediaPacket(positionOnly), tab)).toBe(false)
    expect(bg.accept(mediaPacket(positionOnly, { revision: 2 }), tab)).toBe(true)
    bg.updated(1, { url: youtubeUrl.replace('DemoVideo01','DemoVideo02') })
    expect(bg.accept(mediaPacket(changedSong, { session: 'spa-media', revision: 1 }), { ...tab, url: youtubeUrl.replace('DemoVideo01','DemoVideo02') })).toBe(true)
    expect(bg.accept(mediaPacket(changedSong, { revision: 4, observedAt: Date.now() - 16000 }), tab)).toBe(false)
    expect(bg.accept(mediaPacket({ ...youtubePlaying, sourceSite: 'spotify' }), tab)).toBe(false)
  })
  it('retires the old session at navigation and recovers a new document after worker restart', async () => {
    const api = configured(), bg = createBackground(api), tab = { id: 1, url: youtubeUrl }
    bg.accept(mediaPacket(youtubePlaying), tab)
    bg.updated(1, { status: 'loading' })
    expect(bg.accept(mediaPacket(youtubePlaying, { revision: 2 }), tab)).toBe(false)
    bg.updated(1, { status: 'complete' })
    expect(bg.accept(mediaPacket(youtubePlaying, { session: 'new-document', revision: 1 }), tab)).toBe(true)
    expect(bg.accept(mediaPacket(youtubePlaying, { revision: 3 }), tab)).toBe(false)
    const restarted = createBackground(api)
    expect((await restarted.snapshot()).status).toBe('song-detected')
  })
  it('delivers a replacement media session only after ending the pinned source on reload', async () => {
    vi.useFakeTimers()
    const api = configured(), win = fakeWindow(), bg = installBackground(api)
    const source = new BrowserExtensionSource(win.windowRef)
    const disposeBridge = installChorusBridge(api, win.windowRef)
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    let revision = 1
    api.tabs.query.mockImplementation(async query => query.url ? [{ id: 1, url: revision === 1 ? youtubeUrl : youtubeUrl.replace('DemoVideo01','DemoVideo02'), status: 'complete' }] : [{ id: 99, url: APP_ORIGIN }])
    api.tabs.sendMessage.mockImplementation(async () => mediaPacket(revision === 1 ? youtubePlaying : changedSong, { revision, session: revision === 1 ? 'fixture-session' : 'replacement-media' }))
    api.runtime.sendMessage.mockImplementation((message) => new Promise((resolve) => {
      bg.onMessage(message, { id: api.runtime.id, frameId: 0, tab: { id: 99 }, url: APP_ORIGIN }, resolve)
    }))
    win.raw.postMessage.mockImplementation((message) => win.dispatch(message))
    const delivered = vi.fn()
    source.subscribeStatus(delivered)
    try {
      source.connect()
      await vi.advanceTimersByTimeAsync(0)
      expect(source.getStatus()).toMatchObject({ status: 'song-detected', media: youtubePlaying, sample: { session: 'fixture-session', revision: 1 } })
      for (const listener of api.tabs.onUpdated.listeners) listener(1, { status: 'loading' }, { id: 1, url: youtubeUrl })
      revision = 2
      await vi.advanceTimersByTimeAsync(2500)
      expect(source.getStatus().status).toBe('no-media')
      await vi.advanceTimersByTimeAsync(2500)
      expect(source.getStatus()).toMatchObject({ status: 'song-detected', media: changedSong, sample: { session: 'replacement-media', revision: 2 } })
      expect(delivered).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'song-detected', media: changedSong, sample: expect.objectContaining({ revision: 2 }) }))
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      source.dispose(); disposeBridge(); bg.dispose(); fetchMock.mockRestore(); vi.useRealTimers()
    }
  })
  it('invalidates an in-flight sample on loading without accepting stale revisions on recovery', async () => {
    const api = configured(), bg = createBackground(api), tab = { id: 1, url: youtubeUrl }
    expect(bg.accept(mediaPacket(youtubePlaying), tab)).toBe(true)
    let resolve!: (value: unknown) => void
    api.tabs.sendMessage.mockImplementation(() => new Promise((yes) => { resolve = yes }))
    const pending = bg.snapshot()
    await vi.waitFor(() => expect(api.tabs.sendMessage).toHaveBeenCalled())
    bg.updated(1, { status: 'loading' })
    resolve(mediaPacket(youtubePlaying, { revision: 2 }))
    expect((await pending).status).toBe('no-media')
    expect(bg.accept(mediaPacket(youtubePlaying), tab)).toBe(false)
    bg.updated(1, { status: 'complete' })
    expect(bg.accept(mediaPacket(changedSong, { session: 'spa-media', revision: 1 }), { ...tab, url: youtubeUrl.replace('DemoVideo01','DemoVideo02') })).toBe(true)
    expect(bg.accept(mediaPacket(youtubePlaying, { revision: 2 }), tab)).toBe(false)
  })
  it('drops closed/stale tabs and reports no media or unsupported pages honestly', async () => {
    const api = configured()
    let now = Date.now()
    const bg = createBackground(api, () => now)
    const old = mediaPacket(youtubePlaying, { observedAt: now })
    api.tabs.sendMessage.mockResolvedValue(old)
    expect((await bg.snapshot()).status).toBe('song-detected')
    now += 16001
    expect((await bg.snapshot()).status).toBe('no-media')
    bg.removed(1)
    api.tabs.query.mockResolvedValue([])
    expect((await bg.snapshot()).status).toBe('no-media')
    api.tabs.query.mockResolvedValue([{ id: 2 }]) // No URL access to an unsupported tab.
    expect((await bg.snapshot()).status).toBe('unsupported-page')
  })
  it('registers tab removal/navigation lifecycle listeners', () => {
    const api = configured(), bg = installBackground(api)
    expect(api.runtime.onMessage.listeners.has(bg.onMessage)).toBe(true)
    expect(api.tabs.onRemoved.listeners.has(bg.removed)).toBe(true)
    expect(api.tabs.onUpdated.listeners.has(bg.updated)).toBe(true)
  })
  it('does not resurrect an in-flight sample after tab closure or SPA navigation', async () => {
    const api = configured(), bg = createBackground(api)
    let resolve!: (value: unknown) => void
    api.tabs.sendMessage.mockImplementation(() => new Promise((yes) => { resolve = yes }))
    const waiting = bg.snapshot()
    await vi.waitFor(() => expect(api.tabs.sendMessage).toHaveBeenCalled())
    bg.removed(1)
    resolve(mediaPacket(youtubePlaying))
    expect((await waiting).status).toBe('no-media')
    expect(bg.accept(mediaPacket(positionOnly, { revision: 10 }), { id: 1, url: youtubeUrl })).toBe(true)
    bg.updated(1, { url: youtubeUrl.replace('DemoVideo01','DemoVideo02') })
    expect(bg.accept(mediaPacket(youtubePlaying, { revision: 9 }), { id: 1, url: youtubeUrl })).toBe(false)
    expect(bg.accept(mediaPacket(changedSong, { session: 'new-spa', revision: 1 }), { id: 1, url: youtubeUrl.replace('DemoVideo01','DemoVideo02') })).toBe(true)
  })

  it('does not relabel a cached media sample as a newly observed position', async () => {
    const api = configured(), bg = createBackground(api)
    const original = mediaPacket(youtubePlaying, { observedAt: Date.now() - 7000, revision: 9 })
    api.tabs.sendMessage.mockResolvedValueOnce(original).mockRejectedValueOnce(Error('No fresh sample'))
    const first = await bg.snapshot(), cached = await bg.snapshot()
    expect(first.sample).toEqual({ session: original.session, revision: 9, observedAt: original.observedAt })
    expect(cached.sample).toEqual(first.sample)
    expect(cached.revision).toBeGreaterThan(first.revision)
    expect(cached.observedAt).toBeGreaterThan(original.observedAt)
  })

})
