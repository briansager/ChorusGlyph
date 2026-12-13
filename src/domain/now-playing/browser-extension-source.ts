import type { NowPlayingSource } from './now-playing-source'
import type { NowPlayingState } from './now-playing-types'
import {
  EXTENSION_CHANNEL, isAppOrigin, validBridgeResponse,
  type ExtensionStatus, type BrowserMedia, type BridgeRequest, type BrowserSample,
} from './browser-extension-protocol'

export type BrowserExtensionStatus = { status: ExtensionStatus; media?: BrowserMedia; sample?: BrowserSample }
const empty: NowPlayingState = { title: '', artist: '', position: undefined, playbackState: 'paused' }
/** Advisory metadata transport only. It has no fetch, persistence or lyric-loading capability. */
export class BrowserExtensionSource implements NowPlayingSource {
  private status: BrowserExtensionStatus = { status: 'not-installed' }
  private listeners = new Set<(value: NowPlayingState) => void>()
  private statusListeners = new Set<(value: BrowserExtensionStatus) => void>()
  private installed = false
  private listening = false
  private connected = false
  private pending?: string
  private timeout?: ReturnType<typeof setTimeout>
  private interval?: ReturnType<typeof setInterval>
  private worker?: string
  private revision = -1
  private selectedSession?: string
  constructor(private readonly windowRef: Window = window, private readonly now = () => Date.now()) {}
  getState(): NowPlayingState {
    const media = this.status.media
    return media ? { title: media.title, artist: media.artist ?? '', playbackState: media.playbackState, position: media.position, duration: media.duration } : empty
  }
  getStatus(): BrowserExtensionStatus { return this.status }
  subscribe(listener: (value: NowPlayingState) => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  subscribeStatus(listener: (value: BrowserExtensionStatus) => void): () => void { this.statusListeners.add(listener); return () => { this.statusListeners.delete(listener) } }
  private update(status: BrowserExtensionStatus) {
    this.status = status
    this.statusListeners.forEach((listener) => listener(status))
    this.listeners.forEach((listener) => listener(this.getState()))
  }
  private onVisible = () => {
    if (this.connected && this.windowRef.document?.visibilityState === 'visible') this.request('snapshot')
  }
  private onFocus = (event: Event) => {
    if (event.type === 'focus' && this.connected) this.request('snapshot')
  }
  private listen() {
    if (!this.listening) {
      this.windowRef.addEventListener('message', this.receive)
      if (this.windowRef.document) {
        this.windowRef.addEventListener('focus', this.onFocus)
        this.windowRef.document.addEventListener('visibilitychange', this.onVisible)
      }
      this.listening = true
    }
  }
  start() {
    this.stop()
    if (!isAppOrigin(this.windowRef.location.origin)) { this.update({ status: 'unsupported-page' }); return }
    this.update(this.status)
    this.listen()
    this.request('probe')
  }
  connect() {
    this.stop()
    if (!isAppOrigin(this.windowRef.location.origin)) { this.update({ status: 'unsupported-page' }); return }
    this.connected = true
    this.update(this.status)
    this.listen()
    this.request('snapshot')
    this.interval = setInterval(() => this.request('snapshot'), 2500)
  }
  refresh() {
    if (this.connected) this.request('snapshot')
  }
  disconnect() {
    this.stop()
    this.update({ status: this.installed ? 'installed-disconnected' : 'not-installed' })
  }
  stop() {
    this.connected = false
    if (this.timeout !== undefined) clearTimeout(this.timeout)
    if (this.interval !== undefined) clearInterval(this.interval)
    this.timeout = undefined; this.interval = undefined; this.pending = undefined
    if (this.listening) {
      this.windowRef.removeEventListener('message', this.receive)
      if (this.windowRef.document) {
        this.windowRef.removeEventListener('focus', this.onFocus)
        this.windowRef.document.removeEventListener('visibilitychange', this.onVisible)
      }
    }
    this.listening = false
    this.worker = undefined; this.revision = -1; this.selectedSession = undefined
    this.status = { status: this.installed ? 'installed-disconnected' : 'not-installed' }
  }
  dispose() { this.stop(); this.listeners.clear(); this.statusListeners.clear() }
  private request(type: BridgeRequest['type']) {
    if (this.pending) return
    const requestId = crypto.randomUUID()
    this.pending = requestId
    this.timeout = setTimeout(() => {
      if (this.pending !== requestId) return
      this.pending = undefined
      this.update({ status: this.installed ? 'installed-disconnected' : 'not-installed' })
    }, 1800)
    this.windowRef.postMessage({ channel: EXTENSION_CHANNEL, version: 2, direction: 'to-extension', type, requestId, ...(type === 'snapshot' && this.selectedSession ? { session: this.selectedSession } : {}) } satisfies BridgeRequest, this.windowRef.location.origin)
  }
  private receive = (event: MessageEvent) => {
    if (event.source !== this.windowRef || event.origin !== this.windowRef.location.origin ||
        !validBridgeResponse(event.data, this.now()) || event.data.requestId !== this.pending) return
    const response = event.data
    if (response.workerSession === this.worker && response.revision <= this.revision) return
    this.worker = response.workerSession; this.revision = response.revision
    this.installed = true; this.pending = undefined
    if (this.timeout !== undefined) clearTimeout(this.timeout)
    this.timeout = undefined
    if (!this.connected) { this.update({ status: 'installed-disconnected' }); return }
    if (response.media && (response.media.sourceSite !== 'youtube' || (this.selectedSession && response.sample?.session !== this.selectedSession))) {
      this.selectedSession = undefined
      this.update({ status: response.media.sourceSite !== 'youtube' ? 'unsupported-page' : 'no-media' })
      return
    }
    this.selectedSession = response.sample?.session
    this.update({ status: response.status, ...(response.media ? { media: { ...response.media }, sample: response.sample ? { ...response.sample } : undefined } : {}) })
  }
}
