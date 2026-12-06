/** All workspace navigation uses the page scroll, never ancestor scroll panels. */
export const WORKSPACE_NAVIGATION = 'chorusglyph:workspace-navigation'
export function announceWorkspaceNavigation() { window.dispatchEvent(new Event(WORKSPACE_NAVIGATION)) }
export function pageScrollBehavior(): ScrollBehavior {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
}
export function isContentOpen(element: HTMLElement): boolean {
  if (!element.isConnected) return false
  for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
    if (parent.hidden || (parent instanceof HTMLDetailsElement && !parent.open)) return false
  }
  return true
}
export function revealContent(element: HTMLElement | null, focus = true, content: HTMLElement | null = element) {
  if (!element || !isContentOpen(element)) return
  if (focus) element.focus({ preventScroll: true })
  const rect = (content ?? element).getBoundingClientRect(), margin = 24
  if (rect.height > 0 && Math.abs(rect.top - margin) > 2 && (rect.top < margin || rect.bottom > window.innerHeight - margin)) {
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - margin), behavior: pageScrollBehavior() })
  }
}
/** An async result may reveal once, unless the user navigated away while waiting. */
export function watchRevealIntent() {
  let current = true
  const cancel = () => { current = false }
  const keys = (event: KeyboardEvent) => {
    if (['Tab', 'Escape', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) cancel()
  }
  const events = ['pointerdown', 'touchstart', 'wheel', 'scroll', 'focusin', WORKSPACE_NAVIGATION] as const
  for (const name of events) window.addEventListener(name, cancel, true)
  window.addEventListener('keydown', keys, true)
  const dispose = () => {
    for (const name of events) window.removeEventListener(name, cancel, true)
    window.removeEventListener('keydown', keys, true)
  }
  return { finish: () => { dispose(); return current }, cancel: () => { cancel(); dispose() } }
}
