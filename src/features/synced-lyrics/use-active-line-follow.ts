import { useEffect, useRef, useState } from 'react'
import { pageScrollBehavior, WORKSPACE_NAVIGATION } from '../../shared/ui/workspace-navigation'

/** Display-only page following. Neither playback clock nor focus is changed by a row update. */
export function useActiveLineFollow(document: object, activeId: string | undefined, timed: boolean, editing: boolean) {
  const [session, setSession] = useState<{ document: object; enabled: boolean; paused: string }>({ document, enabled: false, paused: '' })
  const enabled = session.document === document && session.enabled && timed
  const paused = enabled ? session.paused : ''
  const rows = useRef(new Map<string, HTMLDivElement>())
  const controls = useRef<HTMLDivElement>(null)
  const blocked = useRef(false)
  const ownScroll = useRef(false)
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pause = (reason: string) => {
    if (blocked.current) return
    blocked.current = true
    if (ownScroll.current) window.scrollTo({ top: window.scrollY, behavior: 'instant' })
    ownScroll.current = false
    setSession(current => current.document === document && current.enabled ? { ...current, paused: reason } : current)
  }
  useEffect(() => {
    setSession(current => current.document === document ? current : { document, enabled: false, paused: '' })
    blocked.current = false
    if (ownScroll.current) window.scrollTo({ top: window.scrollY, behavior: 'instant' })
    ownScroll.current = false
  }, [document])
  useEffect(() => {
    if (!enabled) return
    const manual = () => pause('Paused after manual scrolling.')
    const pointer = (event: PointerEvent) => { if (event.clientX >= globalThis.document.documentElement.clientWidth) manual() }
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]')) return
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) manual()
    }
    const navigate = () => pause('Paused while using other tools.')
    const scroll = () => { if (!ownScroll.current) manual() }
    const end = () => { ownScroll.current = false }
    window.addEventListener('wheel', manual, { passive: true })
    window.addEventListener('touchstart', manual, { passive: true })
    window.addEventListener('pointerdown', pointer, true)
    window.addEventListener('keydown', key)
    window.addEventListener('scroll', scroll)
    window.addEventListener('scrollend', end)
    window.addEventListener(WORKSPACE_NAVIGATION, navigate)
    return () => {
      window.removeEventListener('wheel', manual); window.removeEventListener('touchstart', manual)
      window.removeEventListener('pointerdown', pointer, true); window.removeEventListener('keydown', key)
      window.removeEventListener('scroll', scroll); window.removeEventListener('scrollend', end)
      window.removeEventListener(WORKSPACE_NAVIGATION, navigate)
      clearTimeout(settle.current)
    }
  }, [enabled, document])
  useEffect(() => {
    if (enabled && editing) pause('Paused while editing a reading.')
  }, [enabled, editing, document])
  useEffect(() => {
    if (!enabled || paused || editing || !activeId) return
    const frame = requestAnimationFrame(() => {
      if (blocked.current) return
      const row = rows.current.get(activeId)
      if (!row) return
      const rect = row.getBoundingClientRect(), height = window.innerHeight
      if (!rect.height) return
      const center = (rect.top + rect.bottom) / 2
      // Comfortable central band avoids movement for nearby rows and handles tall/wrapped rows.
      if ((rect.top >= 24 && rect.bottom <= height - 24 && center >= height * .25 && center <= height * .75) || (rect.height > height - 48 && Math.abs(rect.top - 24) < 2)) return
      const delta = rect.height > height - 48 ? rect.top - 24 : center - height / 2
      const focused = globalThis.document.activeElement as HTMLElement | null
      if (focused?.matches('input, textarea, select, button, summary, a, [contenteditable="true"]') && !controls.current?.contains(focused)) {
        const focusRect = focused.getBoundingClientRect()
        if (focusRect.top - delta < 12 || focusRect.bottom - delta > height - 12) { pause('Paused to keep the focused control in view.'); return }
      }
      ownScroll.current = true
      clearTimeout(settle.current)
      settle.current = setTimeout(() => { ownScroll.current = false }, 1500)
      window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: pageScrollBehavior() })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeId, enabled, paused, editing, document])
  const toggle = (value: boolean) => {
    blocked.current = false
    if (!value && ownScroll.current) window.scrollTo({ top: window.scrollY, behavior: 'instant' })
    ownScroll.current = false
    setSession({ document, enabled: value, paused: '' })
  }
  return { enabled, paused, rows, controls, toggle, resume: () => {
    blocked.current = false
    setSession({ document, enabled: true, paused: '' })
    controls.current?.querySelector('input')?.focus({ preventScroll: true })
  } }
}
