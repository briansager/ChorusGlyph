import { describe, expect, it, vi } from 'vitest'
import { installChorusBridge } from '../../extension/src/chorus-bridge'
import { EXTENSION_CHANNEL } from '../domain/now-playing/browser-extension-protocol'
import { fakeChrome, fakeWindow, youtubePlaying } from './browser-extension-fixtures'
const request = { channel: EXTENSION_CHANNEL, version: 2, direction: 'to-extension', type: 'snapshot', requestId: 'request-one' }
describe('isolated ChorusGlyph content bridge', () => {
  it('rejects foreign origins, subframes, malformed payloads and privilege-bearing commands', () => {
    const api = fakeChrome(), win = fakeWindow(), dispose = installChorusBridge(api, win.windowRef)
    win.dispatch(request, { origin: 'https://evil.test' })
    win.dispatch(request, { source: null })
    win.dispatch({ ...request, url: 'https://evil.test' })
    win.dispatch({ ...request, type: 'load-lyrics' })
    expect(api.runtime.sendMessage).not.toHaveBeenCalled()
    dispose(); expect(win.listeners.size).toBe(0)
    const unsupported = fakeWindow('http://localhost:38471')
    installChorusBridge(api, unsupported.windowRef)
    expect(unsupported.listeners.size).toBe(0)
  })
  it('forwards only a fixed snapshot request and returns validated metadata to the exact origin and nonce', async () => {
    const api = fakeChrome(), win = fakeWindow()
    api.runtime.sendMessage.mockResolvedValue({ workerSession: 'worker', revision: 1, observedAt: Date.now(), status: 'song-detected', media: youtubePlaying, sample: { session: 'content', revision: 1, observedAt: Date.now() } })
    const dispose = installChorusBridge(api, win.windowRef)
    win.dispatch(request)
    await vi.waitFor(() => expect(win.raw.postMessage).toHaveBeenCalled())
    expect(api.runtime.sendMessage).toHaveBeenCalledExactlyOnceWith({ type: 'snapshot', version: 2 })
    expect(win.raw.postMessage).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'request-one', media: youtubePlaying, direction: 'to-page' }), win.raw.location.origin)
    dispose()
  })
  it('drops unexpected worker fields and handles extension-context reload failures without logging metadata', async () => {
    const api = fakeChrome(), win = fakeWindow()
    api.runtime.sendMessage.mockResolvedValue({ status: 'song-detected', media: youtubePlaying, token: 'not allowed' })
    installChorusBridge(api, win.windowRef)
    win.dispatch(request)
    await vi.waitFor(() => expect(win.raw.postMessage).toHaveBeenCalled())
    expect(win.raw.postMessage.mock.lastCall![0]).toMatchObject({ status: 'installed-disconnected' })
    expect(win.raw.postMessage.mock.lastCall![0].media).toBeUndefined()
    api.runtime.sendMessage.mockImplementation(() => { throw Error('Extension context invalidated') })
    win.dispatch({ ...request, requestId: 'after-reload' })
    expect(win.raw.postMessage.mock.lastCall![0]).toMatchObject({ status: 'installed-disconnected', requestId: 'after-reload' })
  })
})
