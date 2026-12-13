import { chromeApi, type ExtensionApi } from './chrome-api'
import { readMedia } from './media-readers'
import { isRecord, mediaSite, youtubeMediaIdentity, type MediaPacket } from '../../src/domain/now-playing/browser-extension-protocol'
const installed = new WeakMap<Window, { api: ExtensionApi; dispose: () => void }>()
export function installMediaContent(api: ExtensionApi, windowRef: Window = window): () => void {
  const existing = installed.get(windowRef)
  if (existing?.api === api) return existing.dispose
  existing?.dispose()
  let session = crypto.randomUUID(), revision = 0, stopped = false, navigating = false, awaitingMetadata = false
  let scheduled: ReturnType<typeof setTimeout> | undefined
  const findVideo = () =>
    windowRef.document.querySelector('#movie_player video.html5-main-video') ??
    windowRef.document.querySelector('#movie_player video[src]') ??
    windowRef.document.querySelector('#movie_player video')
  let href = windowRef.location.href, video = findVideo()
  let identity: string | undefined
  const rotate = () => { session = crypto.randomUUID(); revision = 0; identity = undefined }
  const sample = (): MediaPacket => {
    const currentHref = windowRef.location.href, currentVideo = findVideo()
    if (youtubeMediaIdentity(currentHref) !== youtubeMediaIdentity(href) || mediaSite(currentHref) !== mediaSite(href) || currentVideo !== video) { rotate(); awaitingMetadata = false }
    href = currentHref; video = currentVideo
    const reading = mediaSite(href) !== 'youtube' ? { status: 'unsupported-page' as const }
      : navigating || awaitingMetadata ? { status: 'no-media' as const } : readMedia(windowRef.document, href)
    if (reading.media && identity && identity !== reading.media.mediaIdentity) rotate()
    if (reading.media) identity = reading.media.mediaIdentity
    return { type: 'media-update', version: 2, session, revision: ++revision, observedAt: Date.now(), ...reading }
  }
  const failed = (error: unknown) => { if (error instanceof Error && /extension context invalidated/i.test(error.message)) dispose() }
  const notify = () => {
    if (stopped || scheduled !== undefined) return
    scheduled = setTimeout(() => {
      scheduled = undefined
      try {
        if (!api.runtime.id) { dispose(); return }
        void api.runtime.sendMessage(sample()).catch(failed)
      } catch (error) { failed(error) }
    }, 250)
  }
  const listener = (message: unknown, sender: { id?: string }, respond: (value: unknown) => void) => {
    if (stopped) return
    try {
      if (api.runtime.id && sender.id === api.runtime.id && isRecord(message) && message.type === 'sample' && message.version === 2) {
        // A loading event may retire this instance while the same SPA script stays alive.
        // Rotate only if the worker names our current instance; stale hints cannot rotate a newer one.
        if (message.retiredSession === session) rotate()
        respond(sample())
      }
    } catch { dispose() }
  }
  const mediaEvent = (event: Event) => {
    if (event.target !== findVideo()) return
    if (event.type === 'emptied' || event.type === 'loadedmetadata') { rotate(); awaitingMetadata = event.type === 'emptied' }
    notify()
  }
  const startNavigation = () => { navigating = true; rotate(); notify() }
  const finishNavigation = () => { navigating = false; notify() }
  const historyNavigation = () => { rotate(); notify() }
  const pageShow = () => { rotate(); navigating = false; notify() }
  const events = ['play','pause','playing','waiting','seeking','seeked','ratechange','loadedmetadata','emptied']
  const dispose = () => {
    if (stopped) return
    stopped = true; clearTimeout(scheduled)
    try { api.runtime.onMessage.removeListener(listener) } catch { /* Invalidated context. Native listeners still need cleanup. */ }
    for (const name of events) windowRef.document.removeEventListener(name, mediaEvent, true)
    windowRef.document.removeEventListener('yt-navigate-start', startNavigation, true)
    windowRef.document.removeEventListener('yt-navigate-finish', finishNavigation, true)
    windowRef.removeEventListener('popstate', historyNavigation)
    windowRef.removeEventListener('pagehide', startNavigation)
    windowRef.removeEventListener('pageshow', pageShow)
    installed.delete(windowRef)
  }
  api.runtime.onMessage.addListener(listener)
  for (const name of events) windowRef.document.addEventListener(name, mediaEvent, true)
  windowRef.document.addEventListener('yt-navigate-start', startNavigation, true)
  windowRef.document.addEventListener('yt-navigate-finish', finishNavigation, true)
  windowRef.addEventListener('popstate', historyNavigation)
  windowRef.addEventListener('pagehide', startNavigation)
  windowRef.addEventListener('pageshow', pageShow)
  installed.set(windowRef, { api, dispose })
  return dispose
}
const api = chromeApi()
if (api) installMediaContent(api)
