import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LyricsSourcePanel } from '../features/lyrics-source/LyricsSourcePanel'
import { SyncedLyrics } from '../features/synced-lyrics/SyncedLyrics'
import { BrowserPlaybackClock } from '../domain/now-playing/playback-clock'
import { App } from '../app/App'
import { announceWorkspaceNavigation, revealContent } from '../shared/ui/workspace-navigation'
import { youtubePlaying } from './browser-extension-fixtures'
import type { LrclibSearchResult } from '../domain/lyrics/lrclib-types'

const record: LrclibSearchResult = { id: 1, trackName: 'Original', instrumental: false, syncedLyrics: '[00:00.00]Confirmed original lyric' }
const rect = (top: number, height = 60) => ({ top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON: () => ({}) })
function deferred() {
  let resolve!: (items: LrclibSearchResult[]) => void, reject!: (error: Error) => void
  const promise = new Promise<LrclibSearchResult[]>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return rect(this.parentElement?.className === 'lyric-rows' ? 1200 : this.matches('h3,[role="alert"],#active-lyrics,.search-outcome') ? 1000 : 100)
  })
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })))
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
function searchSetup() {
  const pending = deferred(), searchLyrics = vi.fn().mockReturnValue(pending.promise)
  const result = render(<><button>Other task</button><LyricsSourcePanel onLoaded={vi.fn()} searchPrefill={{ title: 'Original' }} lrclibClient={{ searchLyrics }} /></>)
  fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
  return { ...pending, ...result, searchLyrics }
}

describe('request-specific workspace reveals', () => {
  it('reveals completed results once, focuses their heading, and does not repeat on rerenders', async () => {
    const task = searchSetup()
    await act(async () => task.resolve([record]))
    expect(screen.getByRole('heading', { name: 'Review lyric results' })).toHaveFocus()
    expect(window.scrollTo).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('Search help'))
    expect(window.scrollTo).toHaveBeenCalledTimes(1)
    expect(task.searchLyrics).toHaveBeenCalledTimes(1)
  })
  it('reveals an actionable request error once', async () => {
    const task = searchSetup()
    await act(async () => task.reject(new Error('Local simulated failure')))
    expect(screen.getByRole('alert')).toHaveFocus()
    expect(window.scrollTo).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Search again' })).toBeEnabled()
  })
  it('reveals the same validation error again only for another explicit request', () => {
    render(<LyricsSourcePanel onLoaded={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
    expect(window.scrollTo).toHaveBeenCalledOnce()
    fireEvent.scroll(window)
    expect(window.scrollTo).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
    expect(window.scrollTo).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('alert')).toHaveFocus()
  })
  it.each(['wheel', 'touchstart', 'pointerdown', 'scroll', 'keyboard', 'focus', 'tools'])('does not steal the viewport after navigation by %s', async action => {
    const task = searchSetup()
    if (action === 'keyboard') fireEvent.keyDown(window, { key: 'PageDown' })
    else if (action === 'focus') screen.getByRole('button', { name: 'Other task' }).focus()
    else if (action === 'tools') announceWorkspaceNavigation()
    else fireEvent(window, new Event(action))
    await act(async () => task.resolve([record]))
    expect(screen.getByRole('heading', { name: 'Review lyric results' })).not.toHaveFocus()
    expect(window.scrollTo).not.toHaveBeenCalled()
  })
  it('ignores dismissed and superseded completions, including errors', async () => {
    const task = searchSetup()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => task.reject(new Error('Old request')))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(window.scrollTo).not.toHaveBeenCalled()
  })
  it('only reveals the current request after a stale earlier success', async () => {
    const old = deferred(), fresh = deferred(), searchLyrics = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    render(<LyricsSourcePanel onLoaded={vi.fn()} searchPrefill={{ title: 'Original' }} lrclibClient={{ searchLyrics }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
    fireEvent.click(screen.getByRole('button', { name: 'Search again' }))
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
    await act(async () => old.resolve([{ ...record, trackName: 'Stale version' }]))
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(window.scrollTo).not.toHaveBeenCalled()
    await act(async () => fresh.resolve([record]))
    expect(screen.getByRole('heading', { name: 'Review lyric results' })).toHaveFocus()
    expect(window.scrollTo).toHaveBeenCalledOnce()
  })
  it('does not reveal into a closed source disclosure', async () => {
    const pending = deferred()
    render(<details open><summary>Source tools</summary><LyricsSourcePanel onLoaded={vi.fn()} searchPrefill={{ title: 'Original' }} lrclibClient={{ searchLyrics: () => pending.promise }} /></details>)
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
    fireEvent.click(screen.getByText('Source tools'))
    await act(async () => pending.resolve([record]))
    expect(window.scrollTo).not.toHaveBeenCalled()
  })
  it('reveals confirmation and restores its selection trigger on cancel; confirmation brings the workspace into view', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify([record]), { headers: { 'Content-Type': 'application/json' } })))
    render(<App />)
    fireEvent.click(screen.getByRole('navigation').querySelector('button')!)
    fireEvent.change(screen.getByLabelText('LRCLIB track title'), { target: { value: 'Original' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
    await screen.findByRole('button', { name: 'Select lyrics' })
    fireEvent.click(screen.getByRole('button', { name: 'Select lyrics' }))
    expect(screen.getByRole('heading', { name: 'Replace active lyrics?' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/ }))
    expect(screen.getByRole('button', { name: 'Select lyrics' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Select lyrics' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm replacement' }))
    expect(screen.getByRole('region', { name: 'Synchronized lyrics' })).toHaveFocus()
    expect(screen.getByText('Confirmed original lyric')).toBeInTheDocument()
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 976, behavior: 'smooth' })
  })
  it('uses immediate reduced-motion navigation and avoids scrolling visible content', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })))
    render(<h3 tabIndex={-1}>Result heading</h3>)
    const heading = screen.getByRole('heading')
    revealContent(heading)
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 976, behavior: 'instant' })
    vi.mocked(window.scrollTo).mockClear()
    vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue(rect(100))
    revealContent(heading)
    expect(window.scrollTo).not.toHaveBeenCalled()
  })
})

function followSetup() {
  vi.useFakeTimers()
  const lines = [{ id: 'one', text: 'First original', startTime: 0, endTime: 1 }, { id: 'two', text: 'Wrapped original\nsecond line', startTime: 1, endTime: 3 }, { id: 'three', text: 'Last original', startTime: 3 }]
  const doc = { sourceId: 'paste-text', lines }, clock = new BrowserPlaybackClock(() => 0, () => 10000)
  let revision = 0
  const update = (position: number) => clock.observe({ status: 'song-detected', media: { ...youtubePlaying, position, playbackState: 'paused' }, sample: { session: 'fixture', revision: ++revision, observedAt: 10000 } })
  clock.bind(doc, { status: 'song-detected', media: { ...youtubePlaying, position: 0, playbackState: 'paused' }, sample: { session: 'fixture', revision: 0, observedAt: 10000 } })
  const content = (document = doc) => <><button>Other task</button><SyncedLyrics document={document} lines={document.lines} playbackClock={clock} /></>
  const view = render(content())
  const flush = () => act(() => vi.advanceTimersByTime(32))
  const enable = () => { fireEvent.click(screen.getByRole('checkbox', { name: 'Follow active line' })); flush() }
  return { clock, doc, content, view, enable, flush, seek: (position: number) => { update(position); view.rerender(content()); flush() } }
}
describe('optional active lyric page following', () => {
  it('defaults off, scrolls only on row changes or explicit resume, and leaves focus unchanged', () => {
    const task = followSetup(); task.flush()
    expect(screen.getByRole('checkbox', { name: 'Follow active line' })).not.toBeChecked()
    task.seek(1); expect(window.scrollTo).not.toHaveBeenCalled()
    const checkbox = screen.getByRole('checkbox', { name: 'Follow active line' }); checkbox.focus()
    task.enable(); expect(window.scrollTo).toHaveBeenCalledTimes(1); expect(checkbox).toHaveFocus()
    task.seek(1.5); expect(window.scrollTo).toHaveBeenCalledTimes(1)
    task.seek(3); expect(window.scrollTo).toHaveBeenCalledTimes(2)
    expect(checkbox).toHaveFocus()
    fireEvent.click(checkbox); const afterStop = vi.mocked(window.scrollTo).mock.calls.length
    task.seek(0); expect(window.scrollTo).toHaveBeenCalledTimes(afterStop)
  })
  it.each(['wheel', 'touchstart', 'scroll', 'keyboard', 'scrollbar', 'tools'])('pauses on %s, preserves focus, and resumes only explicitly', action => {
    const task = followSetup(); task.enable(); fireEvent(window, new Event('scrollend'))
    if (action === 'keyboard') fireEvent.keyDown(window, { key: 'PageDown' })
    else if (action === 'scrollbar') fireEvent.pointerDown(window, { clientX: 2000 })
    else if (action === 'tools') announceWorkspaceNavigation()
    else fireEvent(window, new Event(action))
    task.seek(1)
    expect(screen.getByRole('button', { name: 'Resume following' })).toBeInTheDocument()
    expect(window.scrollTo).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Resume following' })); task.flush()
    expect(window.scrollTo).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('checkbox', { name: 'Follow active line' })).toHaveFocus()
  })
  it('ignores its own animated scroll events, respects reduced motion, and avoids unnecessary positioning', () => {
    const task = followSetup()
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })))
    task.enable(); expect(window.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'instant' }))
    fireEvent.scroll(window); expect(screen.queryByRole('button', { name: 'Resume following' })).not.toBeInTheDocument()
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(300))
    task.seek(1); expect(window.scrollTo).toHaveBeenCalledTimes(1)
  })
  it('pauses to protect a focused control and does not revive for a replacement document', () => {
    const task = followSetup()
    const other = screen.getByRole('button', { name: 'Other task' }); other.focus(); task.enable()
    expect(window.scrollTo).not.toHaveBeenCalled(); expect(other).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Resume following' })).toBeInTheDocument()
    task.view.rerender(task.content({ ...task.doc })); task.flush()
    expect(screen.getByRole('checkbox', { name: 'Follow active line' })).not.toBeChecked()
    expect(screen.queryByRole('button', { name: 'Resume following' })).not.toBeInTheDocument()
    task.view.rerender(task.content(task.doc)); task.flush()
    expect(screen.getByRole('checkbox', { name: 'Follow active line' })).not.toBeChecked()
  })
  it('pauses for a reading editor and does not restart when editing ends', () => {
    vi.useFakeTimers()
    const lines = [{ id: 'one', text: 'Original editor line', startTime: 0 }]
    render(<SyncedLyrics lines={lines} romanizedLines={{ one: 'My local reading' }} onReadingOverrideChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Follow active line' }))
    act(() => vi.advanceTimersByTime(32))
    fireEvent.click(screen.getByRole('button', { name: 'Edit reading' }))
    const editor = screen.getByLabelText('Edit reading for Original editor line'); editor.focus()
    fireEvent.change(editor, { target: { value: 'Unsaved local draft' } })
    expect(screen.getByRole('button', { name: 'Resume following' })).toBeInTheDocument()
    const count = vi.mocked(window.scrollTo).mock.calls.length
    act(() => vi.advanceTimersByTime(1000))
    expect(editor).toHaveFocus(); expect(editor).toHaveValue('Unsaved local draft')
    expect(window.scrollTo).toHaveBeenCalledTimes(count)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Resume following' })).toBeInTheDocument()
  })
  it('uses the selected active row for repeated timestamps and handles a row taller than the viewport', () => {
    vi.useFakeTimers()
    const lines = [{ id: 'one', text: 'Repeated original one', startTime: 0, endTime: 2 }, { id: 'two', text: 'Repeated original two', startTime: 0, endTime: 2 }]
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(1000, 1200))
    render(<SyncedLyrics lines={lines} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Follow active line' }))
    act(() => vi.advanceTimersByTime(32))
    expect(screen.getByText('Repeated original one')).toHaveAttribute('data-active', 'true')
    expect(screen.getByText('Repeated original two')).toHaveAttribute('data-active', 'false')
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 976, behavior: 'smooth' })
    act(() => vi.advanceTimersByTime(1000))
    expect(window.scrollTo).toHaveBeenCalledOnce()
  })
  it('does not follow untimed lyrics or a missing active row', () => {
    const { rerender } = render(<SyncedLyrics document={{ sourceId: 'x', lines: [{ id: 'a', text: 'Untimed', startTime: NaN }] }} lines={[{ id: 'a', text: 'Untimed', startTime: NaN }]} />)
    expect(screen.getByRole('checkbox', { name: 'Follow active line' })).toBeDisabled()
    expect(screen.getByText('Unavailable for untimed lyrics.')).toBeInTheDocument()
    rerender(<SyncedLyrics lines={[{ id: 'a', text: 'Later', startTime: 10 }]} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Follow active line' }))
    expect(window.scrollTo).not.toHaveBeenCalled()
  })
  it('scrolls the contained lyric-rows viewport directly when overflowed without scrolling the page', () => {
    const task = followSetup()
    const container = document.querySelector('.lyric-rows') as HTMLDivElement
    const containerScrollTo = vi.fn()
    Object.defineProperties(container, {
      scrollHeight: { value: 1600, configurable: true },
      clientHeight: { value: 400, configurable: true },
      scrollTop: { value: 0, writable: true, configurable: true },
      scrollTo: { value: containerScrollTo, configurable: true },
    })
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(rect(100, 400))
    task.enable()
    expect(containerScrollTo).toHaveBeenCalledTimes(1)
    expect(window.scrollTo).not.toHaveBeenCalled()
    fireEvent(container, new Event('scrollend'))
    fireEvent.scroll(container)
    task.seek(1)
    expect(screen.getByRole('button', { name: 'Resume following' })).toBeInTheDocument()
    expect(containerScrollTo).toHaveBeenCalledTimes(1)
  })
})
