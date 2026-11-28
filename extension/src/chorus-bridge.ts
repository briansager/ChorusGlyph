import {
  EXTENSION_CHANNEL, isAppOrigin, isRecord, onlyKeys, validBridgeRequest, validBridgeResponse,
  type BridgeResponse,
} from '../../src/domain/now-playing/browser-extension-protocol'
import type { ExtensionApi } from './chrome-api'
export function installChorusBridge(api: ExtensionApi, windowRef: Window = window): () => void {
  const origin = windowRef.location.origin
  if (!isAppOrigin(origin)) return () => {}
  const bridgeSession = crypto.randomUUID()
  let fallbackRevision = 0
  const listener = (event: MessageEvent) => {
    if (event.source !== windowRef || event.origin !== origin || !validBridgeRequest(event.data)) return
    const request = event.data
    const reply = (raw: unknown) => {
      const base: Pick<BridgeResponse, 'channel' | 'version' | 'direction' | 'requestId'> = { channel: EXTENSION_CHANNEL, version: 2 as const, direction: 'to-page' as const, requestId: request.requestId }
      const candidate = isRecord(raw) && onlyKeys(raw, ['workerSession','revision','observedAt','status','media','sample']) ? { ...base, ...raw } : undefined
      const response: BridgeResponse = validBridgeResponse(candidate, Date.now()) ? candidate : {
        ...base, workerSession: bridgeSession, revision: ++fallbackRevision,
        observedAt: Date.now(), status: 'installed-disconnected',
      }
      windowRef.postMessage(response, origin)
    }
    try { void api.runtime.sendMessage({ type: request.type, version: 2 }).then(reply).catch(() => reply(undefined)) }
    catch { reply(undefined) }
  }
  windowRef.addEventListener('message', listener)
  return () => windowRef.removeEventListener('message', listener)
}
