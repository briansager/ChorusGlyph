import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackground, installBackground } from '../../extension/src/background-core'
import { fakeChrome, mediaPacket, youtubePlaying, youtubeUrl } from './browser-extension-fixtures'

import type { Tab } from '../../extension/src/chrome-api'
import { installMediaContent } from '../../extension/src/media-content'
import { installChorusBridge } from '../../extension/src/chorus-bridge'
import { BrowserExtensionSource } from '../domain/now-playing/browser-extension-source'
import { BrowserPlaybackClock } from '../domain/now-playing/playback-clock'
import { validBridgeRequest, validBridgeResponse, type MediaPacket } from '../domain/now-playing/browser-extension-protocol'
import { APP_ORIGIN, changedSong, fakeWindow, reply, youtubeDocument, youtubePaused } from './browser-extension-fixtures'
import { EXTENSION_CHANNEL } from '../domain/now-playing/browser-extension-protocol'

describe('19B demonstrated reliability gaps', () => {
  it('reports two playing YouTube tabs as ambiguous rather than following the active-tab ranking', async () => {
    const api = fakeChrome()
    api.tabs.query.mockImplementation(async query => query.url ? [{id:1,url:youtubeUrl,active:true},{id:2,url:youtubeUrl,active:false}] : [])
    api.tabs.sendMessage.mockImplementation(async id => mediaPacket(youtubePlaying,{session:'tab-' + id}))
    expect((await createBackground(api).snapshot()).status).toBe('selection-required')
  })
  it('rejects the retired pre-navigation session even with a later revision', () => {
    const bg = createBackground(fakeChrome()), tab = {id:1,url:youtubeUrl}
    bg.accept(mediaPacket(youtubePlaying),tab)
    bg.updated(1,{status:'loading'})
    expect(bg.accept(mediaPacket(youtubePlaying,{revision:100}),tab)).toBe(false)
  })
  it('unregisters installed worker listeners on disposal', () => {
    const api = fakeChrome(), bg = installBackground(api)
    bg.dispose()
    expect(api.runtime.onMessage.listeners.size).toBe(0)
    expect(api.tabs.onUpdated.listeners.size).toBe(0)
    expect(api.tabs.onRemoved.listeners.size).toBe(0)
  })
})


const cleanups: Array<() => void> = []
beforeEach(() => vi.useFakeTimers())
afterEach(() => { while (cleanups.length) cleanups.pop()!(); vi.restoreAllMocks(); vi.useRealTimers() })
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(yes => { resolve = yes })
  return { promise, resolve }
}
function multiple() {
  const api = fakeChrome()
  let tabs: Tab[] = [{ id: 1, url: youtubeUrl, active: true }, { id: 2, url: youtubeUrl.replace('DemoVideo01','DemoVideo02'), active: false }]
  const media = new Map([[1, { ...youtubePlaying }], [2, { ...changedSong, playbackState: 'paused' as const }]])
  const sessions = new Map([[1, 'source-one'], [2, 'source-two']])
  let revision = 0
  api.tabs.query.mockImplementation(async query => query.url ? tabs : [{ id: 99, url: APP_ORIGIN }])
  api.tabs.sendMessage.mockImplementation(async id => mediaPacket(media.get(id)!, { session: sessions.get(id), revision: ++revision }))
  let bg = installBackground(api)
  cleanups.push(() => bg.dispose())
  return { api, media, sessions, get bg() { return bg }, setTabs: (value: Tab[]) => { tabs = value }, restart: () => { bg.dispose(); bg = installBackground(api) } }
}

describe('stable YouTube selection and authoritative document polling', () => {
  it('keeps a selected paused source while other tabs play, change focus, or change songs', async () => {
    const fixture = multiple()
    const first = await fixture.bg.snapshot()
    expect(first.sample?.session).toBe('source-one')
    fixture.media.set(1, { ...youtubePaused, position: 4 })
    fixture.media.set(2, { ...changedSong, playbackState: 'playing', position: 99 })
    fixture.setTabs([{id:1,url:youtubeUrl,active:false},{id:2,url:youtubeUrl.replace('DemoVideo01','DemoVideo02'),active:true}])
    const pinned = await fixture.bg.snapshot(first.sample!.session)
    expect(pinned).toMatchObject({ media: { title: youtubePlaying.title, playbackState: 'paused', position: 4 }, sample: { session: 'source-one' } })
    expect((await fixture.bg.snapshot()).status).toBe('song-detected')
    expect((await fixture.bg.snapshot('missing-source')).status).toBe('no-media')
  })
  it('does not retire a valid source for a timestamp or playlist-query-only URL update', async () => {
    const fixture = multiple()
    const first = await fixture.bg.snapshot()
    fixture.bg.updated(1, { url: youtubeUrl + '&t=30&list=original' })
    expect((await fixture.bg.snapshot(first.sample!.session)).sample?.session).toBe('source-one')
  })
  it('does not use active-tab or tab-ID tie breakers when all candidates are paused', async () => {
    const fixture = multiple()
    fixture.media.set(1, { ...youtubePaused })
    expect((await fixture.bg.snapshot()).status).toBe('selection-required')
    fixture.media.set(2, { ...changedSong, playbackState: 'playing' })
    expect((await fixture.bg.snapshot()).sample?.session).toBe('source-two')
  })
  it('refuses even a pin if two tabs report the same media-instance token', async () => {
    const fixture=multiple()
    fixture.sessions.set(2,'source-one')
    expect((await fixture.bg.snapshot('source-one')).status).toBe('selection-required')
  })
  it('survives worker restart with the exact pinned source, then ends on closure without substituting another tab', async () => {
    const fixture = multiple()
    const original = await fixture.bg.snapshot()
    fixture.media.set(1, { ...youtubePaused })
    fixture.media.set(2, { ...changedSong, playbackState: 'playing' })
    fixture.restart()
    const restarted = await fixture.bg.snapshot('source-one')
    expect(restarted.workerSession).not.toBe(original.workerSession)
    expect(restarted.sample?.session).toBe('source-one')
    fixture.bg.removed(1)
    fixture.setTabs([{id:2,url:youtubeUrl.replace('DemoVideo01','DemoVideo02')}])
    expect((await fixture.bg.snapshot('source-one')).status).toBe('no-media')
    expect((await fixture.bg.snapshot()).sample?.session).toBe('source-two')
  })
  it('requires a new instance after a same-URL reload and rejects the old session after completion', async () => {
    const fixture = multiple()
    await fixture.bg.snapshot()
    fixture.bg.updated(1, {status:'loading'})
    expect(fixture.bg.accept(mediaPacket(youtubePlaying,{session:'source-one',revision:900}),{id:1,url:youtubeUrl})).toBe(false)
    fixture.bg.updated(1, {status:'complete'})
    expect(fixture.bg.accept(mediaPacket(youtubePlaying,{session:'source-one',revision:901}),{id:1,url:youtubeUrl})).toBe(false)
    fixture.sessions.set(1,'reloaded-source')
    expect((await fixture.bg.snapshot('source-one')).status).toBe('no-media')
    expect((await fixture.bg.snapshot()).sample?.session).toBe('reloaded-source')
  })
  it('ignores unsolicited old-document pushes and enforces browser-owned video identity', async () => {
    const fixture = multiple()
    await fixture.bg.snapshot()
    const respond = vi.fn()
    fixture.bg.onMessage(mediaPacket(changedSong, {session:'late-old-document',revision:999}), {id:fixture.api.runtime.id,frameId:0,documentId:'old-document',url:youtubeUrl,tab:{id:1,url:youtubeUrl}}, respond)
    expect(respond).toHaveBeenCalledWith({}) // Ack only; the observation never updates authoritative state.
    expect(fixture.bg.accept(mediaPacket(changedSong,{session:'wrong-video',revision:1000}),{id:1,url:youtubeUrl})).toBe(false)
    const current = await fixture.bg.snapshot('source-one')
    expect(current.media?.title).toBe(youtubePlaying.title)
    expect(current.sample?.session).toBe('source-one')
  })
  it('clears obsolete cached timing when a current poll reveals a video/URL mismatch', async () => {
    const fixture=multiple()
    await fixture.bg.snapshot()
    expect(fixture.bg.accept(mediaPacket(changedSong,{session:'mismatched',revision:900}),{id:1,url:youtubeUrl})).toBe(false)
    fixture.api.tabs.sendMessage.mockRejectedValue(Error('No usable receiver'))
    expect((await fixture.bg.snapshot('source-one')).status).toBe('no-media')
  })
  it('does not resurrect a closed tab from a delayed tab query', async () => {
    const api = fakeChrome(), query = deferred<Tab[]>()
    api.tabs.query.mockReturnValue(query.promise)
    const bg = createBackground(api); cleanups.push(bg.dispose)
    const pending = bg.snapshot()
    bg.removed(1)
    query.resolve([{id:1,url:youtubeUrl}])
    expect((await pending).status).toBe('no-media')
    expect(api.tabs.sendMessage).not.toHaveBeenCalled()
  })
  it('invalidates only the navigating tab when another source has a pending sample', async () => {
    const fixture = multiple(), sample = deferred<MediaPacket>()
    fixture.api.tabs.sendMessage.mockImplementation(id => id === 1 ? sample.promise : Promise.resolve(mediaPacket(changedSong,{session:'source-two'})))
    const pending = fixture.bg.snapshot('source-one')
    await vi.advanceTimersByTimeAsync(0)
    fixture.bg.updated(2,{url:youtubeUrl.replace('DemoVideo01','DemoVideo02')})
    sample.resolve(mediaPacket(youtubePlaying,{session:'source-one'}))
    expect((await pending).sample?.session).toBe('source-one')
  })
  it('keeps Spotify unavailable even if its packet claims a complete clock', async () => {
    const fixture = multiple()
    fixture.setTabs([{id:1,url:'https://open.spotify.com/'}])
    fixture.media.set(1,{...youtubePlaying,sourceSite:'spotify'})
    expect((await fixture.bg.snapshot()).status).toBe('unsupported-page')
    expect(fixture.api.tabs.sendMessage).not.toHaveBeenCalled()
  })
})

describe('bounded worker and bridge lifecycle', () => {
  it('installs once, cleans once, and does not let an old disposer unregister a new worker', () => {
    const api = fakeChrome(), first = installBackground(api)
    expect(installBackground(api)).toBe(first)
    expect(api.runtime.onMessage.listeners.size).toBe(1)
    first.dispose()
    const next = installBackground(api); cleanups.push(next.dispose)
    first.dispose()
    expect(installBackground(api)).toBe(next)
    expect(api.runtime.onMessage.listeners.size).toBe(1)
  })
  it('bounds hanging queries, caps concurrent snapshots, and cancels all timers on disposal', async () => {
    const api = fakeChrome()
    api.tabs.query.mockReturnValue(new Promise(() => {}))
    const bg = createBackground(api)
    const jobs = Array.from({length:8},()=>bg.snapshot())
    expect((await bg.snapshot()).status).toBe('installed-disconnected')
    expect(vi.getTimerCount()).toBe(8)
    bg.dispose()
    expect(vi.getTimerCount()).toBe(0)
    expect((await Promise.all(jobs)).every(value=>value.status==='installed-disconnected')).toBe(true)
    expect(bg.accept(mediaPacket(youtubePlaying),{id:1,url:youtubeUrl})).toBe(false)
  })
  it('times out queries and samples without accepting late results or renewing cached sample time', async () => {
    const fixture = multiple()
    const original = await fixture.bg.snapshot()
    const held = deferred<MediaPacket>()
    fixture.api.tabs.sendMessage.mockReturnValue(held.promise)
    const pending = fixture.bg.snapshot('source-one')
    await vi.advanceTimersByTimeAsync(1000)
    const cached = await pending
    expect(cached.sample).toEqual(original.sample)
    held.resolve(mediaPacket(youtubePlaying,{session:'late-source',revision:100}))
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(0)
    fixture.api.tabs.query.mockReturnValue(new Promise(()=>{}))
    const query = fixture.bg.snapshot()
    await vi.advanceTimersByTimeAsync(500)
    expect((await query).status).toBe('installed-disconnected')
  })
  it('forwards only a validated opaque pin, bounds pending bridge work, and suppresses superseded replies', async () => {
    const api=fakeChrome(), win=fakeWindow(), a=deferred<unknown>(), b=deferred<unknown>()
    api.runtime.sendMessage.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
    const dispose=installChorusBridge(api,win.windowRef); cleanups.push(dispose)
    expect(installChorusBridge(api,win.windowRef)).toBe(dispose)
    const request={channel:EXTENSION_CHANNEL,version:2,direction:'to-extension',type:'snapshot',requestId:'first',session:'source-one'}
    win.dispatch(request); win.dispatch({...request,requestId:'second'})
    expect(win.listeners.size).toBe(1); expect(vi.getTimerCount()).toBe(1)
    expect(api.runtime.sendMessage).toHaveBeenLastCalledWith({type:'snapshot',version:2,session:'source-one'})
    a.resolve({workerSession:'worker',revision:1,observedAt:Date.now(),status:'no-media'})
    await vi.advanceTimersByTimeAsync(0); expect(win.raw.postMessage).not.toHaveBeenCalled()
    b.resolve({workerSession:'worker',revision:2,observedAt:Date.now(),status:'selection-required'})
    await vi.advanceTimersByTimeAsync(0)
    expect(win.raw.postMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({requestId:'second',status:'selection-required'}),APP_ORIGIN)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('bounds a hung bridge reply and ignores late completion or completion after disposal', async () => {
    const api=fakeChrome(), win=fakeWindow(), pending=deferred<unknown>()
    api.runtime.sendMessage.mockReturnValue(pending.promise)
    const dispose=installChorusBridge(api,win.windowRef)
    const request={channel:EXTENSION_CHANNEL,version:2,direction:'to-extension',type:'snapshot',requestId:'hung'}
    win.dispatch(request); await vi.advanceTimersByTimeAsync(1600)
    expect(win.raw.postMessage).toHaveBeenCalledOnce()
    expect(win.raw.postMessage.mock.lastCall![0]).toMatchObject({status:'installed-disconnected'})
    dispose(); pending.resolve({workerSession:'worker',revision:99,observedAt:Date.now(),status:'no-media'})
    await vi.advanceTimersByTimeAsync(10000)
    expect(win.raw.postMessage).toHaveBeenCalledOnce(); expect(win.listeners.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('removes an invalidated bridge but permits retry after transient worker failures', async () => {
    const api=fakeChrome(), win=fakeWindow()
    api.runtime.sendMessage.mockRejectedValueOnce(Error('Worker unavailable')).mockResolvedValueOnce({workerSession:'worker',revision:1,observedAt:Date.now(),status:'no-media'})
    const dispose=installChorusBridge(api,win.windowRef); cleanups.push(dispose)
    const request={channel:EXTENSION_CHANNEL,version:2,direction:'to-extension',type:'snapshot',requestId:'transient'}
    win.dispatch(request); await vi.advanceTimersByTimeAsync(0); expect(win.listeners.size).toBe(1)
    win.dispatch({...request,requestId:'recovered'}); await vi.advanceTimersByTimeAsync(0)
    expect(win.raw.postMessage.mock.lastCall![0]).toMatchObject({status:'no-media'})
    api.runtime.sendMessage.mockImplementation(()=>{throw Error('Extension context invalidated.')})
    win.dispatch({...request,requestId:'invalidated'})
    expect(win.raw.postMessage.mock.lastCall![0]).toMatchObject({status:'installed-disconnected'})
    expect(win.listeners.size).toBe(0); expect(vi.getTimerCount()).toBe(0)
    const calls=api.runtime.sendMessage.mock.calls.length
    win.dispatch({...request,requestId:'no-retry'}); await vi.advanceTimersByTimeAsync(10000)
    expect(api.runtime.sendMessage).toHaveBeenCalledTimes(calls)
  })
})

function content() {
  const api=fakeChrome(), doc=youtubeDocument()
  api.runtime.sendMessage.mockResolvedValue(undefined)
  const win=Object.assign(new EventTarget(),{document:doc,location:{href:youtubeUrl}}) as unknown as Window
  const dispose=installMediaContent(api,win); cleanups.push(dispose)
  const sample=(message: unknown = {type:'sample',version:2})=>{
    const respond=vi.fn()
    for(const listener of api.runtime.onMessage.listeners) listener(message,{id:api.runtime.id},respond)
    return respond.mock.lastCall?.[0] as MediaPacket
  }
  return {api,doc,win,dispose,sample}
}
describe('YouTube content media-instance lifecycle',()=>{
  it('recovers a live SPA script after loading retires its current instance, without accepting that retired instance again', async () => {
    const fixture=content(), bg=createBackground(fixture.api); cleanups.push(bg.dispose)
    fixture.api.tabs.query.mockImplementation(async query=>query.url?[{id:1,url:youtubeUrl}]:[{id:99,url:APP_ORIGIN}])
    fixture.api.tabs.sendMessage.mockImplementation(async (_id,message)=>fixture.sample(message))
    const first=await bg.snapshot()
    bg.updated(1,{status:'loading'}); bg.updated(1,{status:'complete'})
    expect((await bg.snapshot(first.sample!.session)).status).toBe('no-media')
    const recovered=await bg.snapshot()
    expect(recovered.status).toBe('song-detected')
    expect(recovered.sample?.session).not.toBe(first.sample?.session)
    expect(bg.accept(mediaPacket(youtubePlaying,{session:first.sample!.session,revision:999}),{id:1,url:youtubeUrl})).toBe(false)
  })
  it('ignores a delayed retirement hint after a newer content instance has already been issued', () => {
    const fixture=content(), first=fixture.sample()
    const newer=fixture.sample({type:'sample',version:2,retiredSession:first.session})
    expect(newer.session).not.toBe(first.session)
    expect(fixture.sample({type:'sample',version:2,retiredSession:first.session}).session).toBe(newer.session)
  })
  it('keeps ordinary pause/seek observations in one session with original sample timestamps',()=>{
    const fixture=content(), first=fixture.sample()
    fixture.doc.querySelector('video')!.dispatchEvent(new Event('pause',{bubbles:true}))
    const next=fixture.sample()
    expect(next.session).toBe(first.session); expect(next.revision).toBeGreaterThan(first.revision)
    expect(next.observedAt).toBe(Date.now())
    expect(fixture.api.runtime.onMessage.listeners.size).toBe(1)
  })
  it('retains a valid media instance when only irrelevant query parameters change', () => {
    const fixture=content(), first=fixture.sample()
    fixture.win.location.href += '&t=30&list=original'
    expect(fixture.sample().session).toBe(first.session)
  })
  it('continues sampling after transient worker-message failure without retry loops', async () => {
    const fixture=content()
    fixture.api.runtime.sendMessage.mockRejectedValue(Error('Receiving end temporarily unavailable'))
    fixture.doc.querySelector('video')!.dispatchEvent(new Event('play',{bubbles:true}))
    await vi.advanceTimersByTimeAsync(250)
    expect(fixture.sample().status).toBe('song-detected')
    expect(fixture.api.runtime.onMessage.listeners.size).toBe(1)
    expect(fixture.api.runtime.sendMessage).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('suppresses transitional metadata during SPA navigation and rotates identity before returning new media',()=>{
    const fixture=content(), first=fixture.sample()
    fixture.doc.dispatchEvent(new Event('yt-navigate-start'))
    expect(fixture.sample().status).toBe('no-media')
    fixture.win.location.href=youtubeUrl.replace('DemoVideo01','DemoVideo02')
    fixture.doc.querySelector('ytd-watch-flexy')!.setAttribute('video-id','DemoVideo02')
    expect(fixture.sample().status).toBe('no-media')
    fixture.doc.dispatchEvent(new Event('yt-navigate-finish'))
    const next=fixture.sample()
    expect(next.media?.mediaIdentity).toBe('youtube:DemoVideo02'); expect(next.session).not.toBe(first.session)
  })
  it('detects URL changes without custom SPA events and same-song video-element replacement',()=>{
    const fixture=content(), first=fixture.sample()
    fixture.win.location.href=youtubeUrl.replace('DemoVideo01','DemoVideo02')
    expect(fixture.sample()).toMatchObject({status:'no-media'})
    fixture.doc.querySelector('ytd-watch-flexy')!.setAttribute('video-id','DemoVideo02')
    const second=fixture.sample(); expect(second.session).not.toBe(first.session)
    fixture.doc.querySelector('video')!.replaceWith(youtubeDocument().querySelector('video')!)
    expect(fixture.sample().session).not.toBe(second.session)
  })
  it('retires a media source on emptied/loadedmetadata even with the same URL and DOM element',()=>{
    const fixture=content(), first=fixture.sample(), video=fixture.doc.querySelector('video')!
    video.dispatchEvent(new Event('emptied',{bubbles:true}))
    expect(fixture.sample().status).toBe('no-media')
    video.dispatchEvent(new Event('loadedmetadata',{bubbles:true}))
    const next=fixture.sample()
    expect(next.status).toBe('song-detected'); expect(next.session).not.toBe(first.session)
  })
  it('handles popstate and back-forward cache restoration without reusing the prior instance',()=>{
    const fixture=content(), first=fixture.sample()
    fixture.win.dispatchEvent(new Event('popstate'))
    const history=fixture.sample(); expect(history.status).toBe('song-detected'); expect(history.session).not.toBe(first.session)
    fixture.win.dispatchEvent(new Event('pagehide')); expect(fixture.sample().status).toBe('no-media')
    fixture.win.dispatchEvent(new Event('pageshow')); expect(fixture.sample().session).not.toBe(history.session)
  })
  it('installs once, coalesces notifications, and removes native/runtime listeners on invalidation',async()=>{
    const fixture=content()
    expect(installMediaContent(fixture.api,fixture.win)).toBe(fixture.dispose)
    expect(fixture.api.runtime.onMessage.listeners.size).toBe(1)
    fixture.api.runtime.sendMessage.mockRejectedValue(Error('Extension context invalidated.'))
    for(let index=0;index<50;index++) fixture.doc.querySelector('video')!.dispatchEvent(new Event('play',{bubbles:true}))
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(250)
    expect(fixture.api.runtime.sendMessage).toHaveBeenCalledOnce()
    expect(fixture.api.runtime.onMessage.listeners.size).toBe(0)
    fixture.doc.querySelector('video')!.dispatchEvent(new Event('play',{bubbles:true}))
    await vi.advanceTimersByTimeAsync(5000)
    expect(fixture.api.runtime.sendMessage).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0)
  })
  it('does not advertise Spotify and does not emit queued notifications after cleanup',async()=>{
    const fixture=content()
    fixture.win.location.href='https://open.spotify.com/'
    const unsupported=fixture.sample()
    expect(unsupported.status).toBe('unsupported-page'); expect(unsupported.media).toBeUndefined()
    fixture.doc.querySelector('video')!.dispatchEvent(new Event('play',{bubbles:true}))
    fixture.dispose(); await vi.advanceTimersByTimeAsync(1000)
    expect(fixture.api.runtime.sendMessage).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0)
  })
})

describe('frontend pins, lifecycle, and protocol bounds',()=>{
  it('preserves a valid pin through a worker restart and never rebinds after navigation or reconnect',async()=>{
    const fixture=multiple(), win=fakeWindow(), dispose=installChorusBridge(fixture.api,win.windowRef)
    cleanups.push(dispose)
    fixture.api.runtime.sendMessage.mockImplementation(message=>new Promise(resolve=>fixture.bg.onMessage(message,{id:fixture.api.runtime.id,frameId:0,tab:{id:99},url:APP_ORIGIN},resolve)))
    win.raw.postMessage.mockImplementation(message=>win.dispatch(message))
    const source=new BrowserExtensionSource(win.windowRef), clock=new BrowserPlaybackClock()
    cleanups.push(()=>source.dispose())
    source.subscribeStatus(status=>clock.observe(status))
    const doc={sourceId:'paste-text',lines:[{id:'one',text:'Original unchanged lyric',startTime:0}]}
    source.connect(); await vi.advanceTimersByTimeAsync(0)
    expect(clock.bind(doc,source.getStatus())).toBe(true)
    fixture.media.set(1,{...youtubePaused});fixture.media.set(2,{...changedSong,playbackState:'playing'})
    fixture.restart();await vi.advanceTimersByTimeAsync(2500)
    const requests=win.raw.postMessage.mock.calls.map(call=>call[0]).filter(message=>message.direction==='to-extension')
    expect(requests.at(-1).session).toBe('source-one')
    expect(source.getStatus().sample?.session).toBe('source-one');expect(clock.getView()).toMatchObject({following:true,status:'Paused'})
    fixture.bg.updated(1,{status:'loading'});fixture.bg.updated(1,{status:'complete'});fixture.sessions.set(1,'reloaded-source')
    await vi.advanceTimersByTimeAsync(2500)
    expect(clock.getView().following).toBe(false)
    await vi.advanceTimersByTimeAsync(2500)
    expect(source.getStatus().sample?.session).toBe('source-two');expect(clock.getView().following).toBe(false)
    source.connect();await vi.advanceTimersByTimeAsync(0)
    expect(clock.getView().following).toBe(false)
    expect(doc.lines[0].text).toBe('Original unchanged lyric')
  })
  it('refuses a competing session even if an old worker ignores the pin, and drops delayed replies after reconnect',()=>{
    const win=fakeWindow(),source=new BrowserExtensionSource(win.windowRef);cleanups.push(()=>source.dispose())
    source.connect();const first=win.lastRequest();win.dispatch(reply(first))
    vi.advanceTimersByTime(2500);expect(win.lastRequest().session).toBe('fixture-session')
    win.dispatch(reply(win.lastRequest(),{revision:2,sample:{session:'competing-session',revision:2,observedAt:Date.now()}}))
    expect(source.getStatus().status).toBe('no-media')
    source.connect();const current=win.lastRequest()
    win.dispatch(reply(first,{revision:999}));expect(source.getStatus().media).toBeUndefined()
    win.dispatch(reply(current,{revision:3}));expect(source.getStatus().sample?.session).toBe('fixture-session')
    source.connect();source.connect();expect(win.listeners.size).toBe(1);expect(vi.getTimerCount()).toBe(2)
    source.dispose();expect(vi.getTimerCount()).toBe(0);expect(win.listeners.size).toBe(0)
  })
  it('validates optional pin and ambiguity state without accepting URLs, extra fields, or media on unavailable responses',()=>{
    const win=fakeWindow(),source=new BrowserExtensionSource(win.windowRef);cleanups.push(()=>source.dispose())
    source.connect();const request=win.lastRequest()
    expect(validBridgeRequest({...request,session:'media-instance'})).toBe(true)
    expect(validBridgeRequest({...request,session:'https://www.youtube.com/watch?v=DemoVideo01'})).toBe(false)
    expect(validBridgeRequest({...request,type:'probe',session:'media-instance'})).toBe(false)
    expect(validBridgeRequest({...request,tabId:1})).toBe(false)
    const response=reply(request,{status:'selection-required',media:undefined})
    expect(validBridgeResponse(response,Date.now())).toBe(true)
    expect(validBridgeResponse({...response,media:youtubePlaying},Date.now())).toBe(false)
    win.dispatch(response);expect(source.getStatus()).toEqual({status:'selection-required'})
    expect(source.getState().title).toBe('')
  })
})
