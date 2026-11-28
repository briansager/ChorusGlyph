import { chromeApi, type ExtensionApi } from './chrome-api'
import { readMedia } from './media-readers'
import { isRecord, type MediaPacket } from '../../src/domain/now-playing/browser-extension-protocol'
export function installMediaContent(api: ExtensionApi, windowRef: Window = window): () => void {
  const session = crypto.randomUUID()
  let revision = 0, scheduled: ReturnType<typeof setTimeout> | undefined
  const sample = (): MediaPacket => ({
    type: 'media-update', version: 2, session, revision: ++revision, observedAt: Date.now(),
    ...readMedia(windowRef.document, windowRef.location.href),
  })
  const listener = (message: unknown, sender: { id?: string }, respond: (value: unknown) => void) => {
    if (sender.id === api.runtime.id && isRecord(message) && message.type === 'sample' && message.version === 2) respond(sample())
  }
  const notify = () => {
    if (scheduled !== undefined) return
    scheduled = setTimeout(() => {
      scheduled = undefined
      try { void api.runtime.sendMessage(sample()).catch(() => { /* reload/disconnect */ }) }
      catch { /* Invalidated extension context: no logging or persistence. */ }
    }, 250)
  }
  api.runtime.onMessage.addListener(listener)
  for (const name of ['play','pause','playing','waiting','seeking','seeked','ratechange','loadedmetadata','emptied','yt-navigate-finish','popstate']) windowRef.document.addEventListener(name, notify, true)
  windowRef.addEventListener('pagehide', notify)
  return () => {
    if (scheduled !== undefined) clearTimeout(scheduled)
    api.runtime.onMessage.removeListener(listener)
    for (const name of ['play','pause','playing','waiting','seeking','seeked','ratechange','loadedmetadata','emptied','yt-navigate-finish','popstate']) windowRef.document.removeEventListener(name, notify, true)
    windowRef.removeEventListener('pagehide', notify)
  }
}
const api = chromeApi()
if (api) installMediaContent(api)
