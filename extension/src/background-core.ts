import type { ExtensionApi, Sender, Tab } from './chrome-api'
import {
  MEDIA_PATTERNS, isAppOrigin, originOf, mediaSite, validMediaPacket, isRecord, onlyKeys, fresh,
  type MediaPacket, type BrowserMedia, type BridgeResponse,
} from '../../src/domain/now-playing/browser-extension-protocol'
type Snapshot = Pick<BridgeResponse, 'workerSession' | 'revision' | 'observedAt' | 'status' | 'media' | 'sample'>
type Entry = { packet: MediaPacket; startedAt: number }
async function bounded<T>(operation: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([operation, new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 1000) })]) }
  catch { return undefined }
  finally { if (timer !== undefined) clearTimeout(timer) }
}
export function createBackground(api: ExtensionApi, now = () => Date.now()) {
  const entries = new Map<number, Entry>()
  const retired = new Map<number, Set<string>>()
  const latest = new Map<number, Pick<MediaPacket, 'session' | 'revision' | 'observedAt'>>()
  const generations = new Map<number, number>()
  const workerSession = crypto.randomUUID()
  let revision = 0
  const retire = (tabId: number, session: string) => {
    const sessions = retired.get(tabId) ?? new Set<string>()
    sessions.add(session)
    if (sessions.size > 16) sessions.delete(sessions.values().next().value!)
    retired.set(tabId, sessions)
  }
  const accept = (packet: unknown, tab: Tab) => {
    if (tab.id === undefined || !tab.url || !mediaSite(tab.url) || !validMediaPacket(packet, now())) return false
    if (packet.media && packet.media.sourceSite !== mediaSite(tab.url)) return false
    const old = entries.get(tab.id)
    const previous = latest.get(tab.id)
    if (retired.get(tab.id)?.has(packet.session)) return false
    if (previous && (packet.observedAt < previous.observedAt || (packet.session === previous.session && packet.revision <= previous.revision))) return false
    if (previous && packet.session !== previous.session) retire(tab.id, previous.session)
    latest.set(tab.id, { session: packet.session, revision: packet.revision, observedAt: packet.observedAt })
    const newlyPlaying = packet.media?.playbackState === 'playing' &&
      (old?.packet.media?.playbackState !== 'playing' || old.packet.media.mediaIdentity !== packet.media.mediaIdentity)
    entries.set(tab.id, { packet, startedAt: newlyPlaying ? now() : old?.startedAt ?? now() })
    return true
  }
  const result = (status: Snapshot['status'], packet?: MediaPacket): Snapshot => ({
    workerSession, revision: ++revision, observedAt: now(), status, ...(packet?.media ? { media: { ...packet.media }, sample: { session: packet.session, revision: packet.revision, observedAt: packet.observedAt } } : {}),
  })
  const snapshot = async (): Promise<Snapshot> => {
    const [tabs, active] = await Promise.all([
      api.tabs.query({ url: MEDIA_PATTERNS }),
      api.tabs.query({ active: true, lastFocusedWindow: true }),
    ])
    const ids = new Set(tabs.map((tab) => tab.id))
    for (const id of entries.keys()) if (!ids.has(id)) { entries.delete(id); retired.delete(id); latest.delete(id) }
    await Promise.all(tabs.map(async (tab) => {
      if (tab.id === undefined) return
      const generation = generations.get(tab.id) ?? 0
      const packet = await bounded(api.tabs.sendMessage(tab.id, { type: 'sample', version: 2 }))
      if (packet && generation === (generations.get(tab.id) ?? 0)) accept(packet, tab)
    }))
    const candidates = tabs.map((tab) => ({ tab, entry: tab.id === undefined ? undefined : entries.get(tab.id) }))
      .filter((item) => item.entry && fresh(item.entry.packet.observedAt, now()))
    const songs = candidates.filter((item) => item.entry!.packet.status === 'song-detected')
    songs.sort((a, b) => {
      const playing = Number(b.entry!.packet.media!.playbackState === 'playing') - Number(a.entry!.packet.media!.playbackState === 'playing')
      return playing || Number(Boolean(b.tab.active)) - Number(Boolean(a.tab.active)) ||
        b.entry!.startedAt - a.entry!.startedAt || (a.tab.id ?? 0) - (b.tab.id ?? 0)
    })
    if (songs[0]) return result('song-detected', songs[0].entry!.packet)
    const activeTab = active[0]
    const activeOrigin = activeTab?.url ? originOf(activeTab.url) : undefined
    if (candidates.some((item) => item.entry!.packet.status === 'unsupported-page') ||
        (activeTab && (!activeOrigin || (!isAppOrigin(activeOrigin) && !mediaSite(activeTab.url!))))) return result('unsupported-page')
    return result('no-media')
  }
  const onMessage = (message: unknown, sender: Sender, respond: (value: unknown) => void) => {
    if (sender.id !== api.runtime.id || sender.frameId !== 0 || sender.tab?.id === undefined) return
    const url = sender.url ?? sender.tab.url ?? ''
    if (mediaSite(url)) { accept(message, { ...sender.tab, url }); return }
    if (!isAppOrigin(originOf(url) ?? '') || !isRecord(message) || !onlyKeys(message, ['type','version']) || message.version !== 2) return
    if (message.type === 'probe') { respond(result('installed-disconnected')); return }
    if (message.type !== 'snapshot') return
    void snapshot().then(respond).catch(() => respond(result('installed-disconnected')))
    return true // Compatible with Chrome and Edge versions without Promise listener responses.
  }
  const removed = (tabId: number) => { entries.delete(tabId); retired.delete(tabId); latest.delete(tabId); generations.set(tabId, (generations.get(tabId) ?? 0) + 1) }
  const updated = (tabId: number, change: { status?: string; url?: string }) => {
    if (change.status === 'loading' || change.url) {
      generations.set(tabId, (generations.get(tabId) ?? 0) + 1)
      // Loading can be SPA navigation with the same live content script.
      // accept() retires the old session only after accepting its replacement.
      entries.delete(tabId)
    }
  }
  return { snapshot, accept, onMessage, removed, updated, dispose: () => { entries.clear(); retired.clear(); latest.clear(); generations.clear() } }
}
export function installBackground(api: ExtensionApi) {
  const background = createBackground(api)
  api.runtime.onMessage.addListener(background.onMessage)
  api.tabs.onRemoved.addListener(background.removed)
  api.tabs.onUpdated.addListener(background.updated)
  return background
}
