export type Tab = { id?: number; url?: string; active?: boolean; status?: 'loading' | 'complete' }
export type Sender = { id?: string; tab?: Tab; frameId?: number; documentId?: string; url?: string }
type Event<T> = { addListener(listener: T): void; removeListener(listener: T): void }
export type MessageListener = (message: unknown, sender: Sender, respond: (value: unknown) => void) => boolean | void
/** Deliberately excludes storage, cookies, credentials, scripting and network APIs. */
export type ExtensionApi = {
  runtime: { id: string; onMessage: Event<MessageListener>; sendMessage(message: unknown): Promise<unknown> }
  tabs: {
    query(query: { url?: string[]; active?: boolean; lastFocusedWindow?: boolean }): Promise<Tab[]>
    sendMessage(tabId: number, message: unknown, options?: { frameId: number }): Promise<unknown>
    onRemoved: Event<(tabId: number) => void>
    onUpdated: Event<(tabId: number, change: { status?: string; url?: string }, tab: Tab) => void>
  }
}
export function chromeApi(): ExtensionApi | undefined {
  return (globalThis as unknown as { chrome?: ExtensionApi }).chrome
}
