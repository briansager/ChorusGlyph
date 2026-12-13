import type { ExtensionApi, Sender, Tab } from './chrome-api'
import {
  MEDIA_PATTERNS, isAppOrigin, originOf, mediaSite, validMediaPacket, isRecord, onlyKeys, fresh, validSourceSession, youtubeMediaIdentity,
  type MediaPacket, type BridgeResponse,
} from '../../src/domain/now-playing/browser-extension-protocol'

type Snapshot = Pick<BridgeResponse, 'workerSession' | 'revision' | 'observedAt' | 'status' | 'media' | 'sample'>
export function createBackground(api: ExtensionApi, now = () => Date.now()) {
  const entries = new Map<number, MediaPacket>()
  const retired = new Map<number, Set<string>>()
  const latest = new Map<number, Pick<MediaPacket, 'session' | 'revision' | 'observedAt'>>()
  const loading = new Set<number>()
  const pageIdentity = new Map<number, string | undefined>()
  const jobs = new Set<Set<number>>()
  const pending = new Set<() => void>()
  const workerSession = crypto.randomUUID()
  let revision = 0, disposed = false
  const bounded = <T>(operation: () => Promise<T>, delay: number): Promise<T | undefined> => new Promise(resolve => {
    let finished = false
    const finish = (value?: T) => {
      if (finished) return
      finished = true; clearTimeout(timer); pending.delete(cancel); resolve(value)
    }
    const cancel = () => finish()
    const timer = setTimeout(cancel, delay)
    pending.add(cancel)
    try { void operation().then(value => finish(value), cancel) } catch { cancel() }
  })
  const retire = (tabId: number, session: string) => {
    const sessions = retired.get(tabId) ?? new Set<string>()
    sessions.add(session)
    if (sessions.size > 16) sessions.delete(sessions.values().next().value!)
    retired.set(tabId, sessions)
  }
  const accept = (packet: unknown, tab: Tab) => {
    if (disposed || tab.id === undefined || !tab.url || mediaSite(tab.url) !== 'youtube' || loading.has(tab.id) || tab.status === 'loading' || !validMediaPacket(packet, now())) return false
    // Page identity must agree with browser-owned tab identity, not just its origin.
    const expectedIdentity = youtubeMediaIdentity(tab.url)
    if (packet.media && (!expectedIdentity || packet.media.sourceSite !== 'youtube' || packet.media.mediaIdentity !== expectedIdentity)) { entries.delete(tab.id); return false }
    const previous = latest.get(tab.id)
    if (retired.get(tab.id)?.has(packet.session)) return false
    if (previous && (packet.observedAt < previous.observedAt || (packet.session === previous.session && packet.revision <= previous.revision))) return false
    if (previous && packet.session !== previous.session) retire(tab.id, previous.session)
    latest.set(tab.id, { session: packet.session, revision: packet.revision, observedAt: packet.observedAt })
    pageIdentity.set(tab.id, expectedIdentity)
    entries.set(tab.id, packet)
    return true
  }
  const result = (status: Snapshot['status'], packet?: MediaPacket): Snapshot => ({
    workerSession, revision: ++revision, observedAt: now(), status,
    ...(packet?.media ? { media: { ...packet.media }, sample: { session: packet.session, revision: packet.revision, observedAt: packet.observedAt } } : {}),
  })
  const forget = (tabId: number) => { entries.delete(tabId); retired.delete(tabId); latest.delete(tabId); loading.delete(tabId); pageIdentity.delete(tabId) }
  const snapshot = async (session?: string): Promise<Snapshot> => {
    if (disposed || jobs.size >= 8) return result('installed-disconnected')
    const invalidated = new Set<number>()
    jobs.add(invalidated)
    try {
      const queries = await bounded(() => Promise.all([
        api.tabs.query({ url: MEDIA_PATTERNS }), api.tabs.query({ active: true, lastFocusedWindow: true }),
      ]), 500)
      if (!queries || disposed) return result('installed-disconnected')
      const [tabs, active] = queries
      const ids = new Set(tabs.map(tab => tab.id))
      for (const map of [entries, retired, latest, pageIdentity]) for (const id of map.keys()) if (!ids.has(id)) forget(id)
      for (const id of loading) if (!ids.has(id)) forget(id)
      for (const tab of tabs) if (tab.id !== undefined && tab.status === 'complete') loading.delete(tab.id)
      const youtube = tabs.filter(tab => tab.id !== undefined && tab.url && mediaSite(tab.url) === 'youtube' && !invalidated.has(tab.id) && !loading.has(tab.id) && tab.status !== 'loading')
      await Promise.all(youtube.map(async tab => {
        const previous = latest.get(tab.id!)
        const retiredSession = previous && retired.get(tab.id!)?.has(previous.session) ? previous.session : undefined
        const packet = await bounded(() => api.tabs.sendMessage(tab.id!, { type: 'sample', version: 2, ...(retiredSession ? { retiredSession } : {}) }, { frameId: 0 }), 1000)
        if (packet && !disposed && !invalidated.has(tab.id!)) accept(packet, tab)
      }))
      if (disposed) return result('installed-disconnected')
      const candidates = youtube.filter(tab => !invalidated.has(tab.id!) && !loading.has(tab.id!))
        .map(tab => entries.get(tab.id!)).filter((packet): packet is MediaPacket => Boolean(packet && fresh(packet.observedAt, now())))
      const songs = candidates.filter(packet => packet.status === 'song-detected')
      // A pinned media instance wins even if paused, another tab starts, or the worker restarts.
      if (session) {
        const matches = songs.filter(packet => packet.session === session)
        return matches.length === 1 ? result('song-detected', matches[0]) : result(matches.length > 1 ? 'selection-required' : 'no-media')
      }
      const playing = songs.filter(packet => packet.media!.playbackState === 'playing')
      const choices = playing.length ? playing : songs
      if (choices.length === 1) return result('song-detected', choices[0])
      if (choices.length > 1) return result('selection-required')
      const activeTab = active[0], activeOrigin = activeTab?.url ? originOf(activeTab.url) : undefined
      if (candidates.some(packet => packet.status === 'unsupported-page') || tabs.some(tab => tab.url && mediaSite(tab.url) === 'spotify') ||
          (activeTab && (!activeOrigin || (!isAppOrigin(activeOrigin) && !mediaSite(activeTab.url!))))) return result('unsupported-page')
      return result('no-media')
    } finally { jobs.delete(invalidated) }
  }
  const onMessage = (message: unknown, sender: Sender, respond: (value: unknown) => void) => {
    if (disposed || sender.id !== api.runtime.id) return
    if (!sender.tab && sender.url?.startsWith('chrome-extension://' + api.runtime.id + '/') &&
        isRecord(message) && onlyKeys(message, ['type','version']) && message.type === 'popup-status' && message.version === 2) {
      void snapshot().then(respond).catch(() => respond(result('installed-disconnected')))
      return true
    }
    if (sender.frameId !== 0 || sender.tab?.id === undefined) return
    const url = sender.url ?? sender.tab.url ?? ''
    // Unsolicited observations cannot authenticate a currently live document. Only poll replies
    // routed by Chrome to the current top frame may update the authoritative cache.
    if (mediaSite(url)) { if (validMediaPacket(message, now())) respond({}); return }
    if (!isAppOrigin(originOf(url) ?? '') || !isRecord(message) || !onlyKeys(message, ['type','version','session']) || message.version !== 2 ||
        (message.session !== undefined && !validSourceSession(message.session))) return
    if (message.type === 'probe' && message.session === undefined) { respond(result('installed-disconnected')); return }
    if (message.type !== 'snapshot') return
    void snapshot(message.session as string | undefined).then(respond).catch(() => respond(result('installed-disconnected')))
    return true
  }
  const removed = (tabId: number) => { for (const job of jobs) job.add(tabId); forget(tabId) }
  const updated = (tabId: number, change: { status?: string; url?: string }) => {
    if (change.status === 'complete') loading.delete(tabId)
    if (change.status !== 'loading' && !change.url) return
    if (change.status !== 'loading' && change.url && pageIdentity.get(tabId) && pageIdentity.get(tabId) === youtubeMediaIdentity(change.url)) return
    for (const job of jobs) job.add(tabId)
    const previous = latest.get(tabId)
    if (previous) {
      retire(tabId, previous.session)
      if (change.status === 'loading') loading.add(tabId)
    }
    entries.delete(tabId)
  }
  return { snapshot, accept, onMessage, removed, updated, dispose: () => {
    disposed = true
    for (const cancel of pending) cancel()
    entries.clear(); retired.clear(); latest.clear(); loading.clear(); pageIdentity.clear()
  } }
}
const installed = new WeakMap<ExtensionApi, ReturnType<typeof createBackground>>()
export function installBackground(api: ExtensionApi) {
  const existing = installed.get(api)
  if (existing) return existing
  const background = createBackground(api), clear = background.dispose
  let stopped = false
  background.dispose = () => {
    if (stopped) return
    stopped = true
    api.runtime.onMessage.removeListener(background.onMessage)
    api.tabs.onRemoved.removeListener(background.removed)
    api.tabs.onUpdated.removeListener(background.updated)
    installed.delete(api); clear()
  }
  api.runtime.onMessage.addListener(background.onMessage)
  api.tabs.onRemoved.addListener(background.removed)
  api.tabs.onUpdated.addListener(background.updated)
  installed.set(api, background)
  return background
}
