import {
  EXTENSION_CHANNEL, isAppOrigin, isRecord, onlyKeys, validBridgeRequest, validBridgeResponse,
  type BridgeResponse,
} from '../../src/domain/now-playing/browser-extension-protocol'
import type { ExtensionApi } from './chrome-api'
const installed = new WeakMap<Window, { api: ExtensionApi; dispose: () => void }>()
export function installChorusBridge(api: ExtensionApi, windowRef: Window = window): () => void {
  const origin = windowRef.location.origin
  if (!isAppOrigin(origin)) return () => {}
  const existing = installed.get(windowRef)
  if (existing?.api === api) return existing.dispose
  existing?.dispose()
  const bridgeSession = crypto.randomUUID()
  let fallbackRevision = 0, generation = 0, alive = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const dispose = () => {
    if (!alive) return
    alive = false; generation++; clearTimeout(timer)
    windowRef.removeEventListener('message', listener)
    installed.delete(windowRef)
  }
  const listener = (event: MessageEvent) => {
    if (!alive || event.source !== windowRef || event.origin !== origin || !validBridgeRequest(event.data)) return
    const request = event.data, current = ++generation
    clearTimeout(timer)
    const reply = (raw: unknown) => {
      if (!alive || current !== generation) return
      generation++; clearTimeout(timer)
      const base: Pick<BridgeResponse, 'channel' | 'version' | 'direction' | 'requestId'> = { channel: EXTENSION_CHANNEL, version: 2, direction: 'to-page', requestId: request.requestId }
      const candidate = isRecord(raw) && onlyKeys(raw, ['workerSession','revision','observedAt','status','media','sample']) ? { ...base, ...raw } : undefined
      const response: BridgeResponse = validBridgeResponse(candidate, Date.now()) ? candidate : {
        ...base, workerSession: bridgeSession, revision: ++fallbackRevision,
        observedAt: Date.now(), status: 'installed-disconnected',
      }
      windowRef.postMessage(response, origin)
    }
    const failed = (error: unknown) => {
      reply(undefined)
      if (error instanceof Error && /extension context invalidated/i.test(error.message)) dispose()
    }
    // One bounded pending reply per bridge; superseded/disposed jobs cannot post later.
    timer = setTimeout(() => reply(undefined), 1600)
    try { void api.runtime.sendMessage({ type: request.type, version: 2, ...(request.session ? { session: request.session } : {}) }).then(reply, failed) }
    catch (error) { failed(error) }
  }
  windowRef.addEventListener('message', listener)
  installed.set(windowRef, { api, dispose })
  return dispose
}
