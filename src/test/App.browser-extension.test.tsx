import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { BrowserExtensionStatus } from '../domain/now-playing/browser-extension-source'
import { youtubePlaying, youtubePaused, positionOnly, changedSong } from './browser-extension-fixtures'

const transport = vi.hoisted(() => ({
  listeners: new Set<(value: BrowserExtensionStatus) => void>(),
  start: vi.fn(), connect: vi.fn(), stop: vi.fn(),
}))
vi.mock('../domain/now-playing/browser-extension-source', () => ({
  BrowserExtensionSource: class {
    getStatus() { return { status: 'not-installed' } }
    subscribeStatus(listener: (value: BrowserExtensionStatus) => void) {
      transport.listeners.add(listener)
      return () => transport.listeners.delete(listener)
    }
    start() { transport.start(); for (const listener of transport.listeners) listener({ status: 'not-installed' }) }
    connect() { transport.connect() }
    stop() { transport.stop() }
    disconnect() { for (const listener of transport.listeners) listener({ status: 'installed-disconnected' }) }
  },
}))
import { App } from '../app/App'
function emit(status: BrowserExtensionStatus) { act(() => { for (const listener of transport.listeners) listener(status) }) }
function chooseExtension() {
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Browser extension · Optional' })) }
async function loadManual() {
  fireEvent.click(screen.getByRole('button', { name: 'Load lyrics' }))
  fireEvent.change(screen.getByLabelText('Timed LRC text'), { target: { value: '[00:00.00]My original active lyric' } })
  fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }))
  await screen.findByText('My original active lyric')
  return screen.getByRole('region', { name: 'Synchronized lyrics' })
}

describe('App browser extension integration', () => {
  beforeEach(() => { transport.listeners.clear(); vi.clearAllMocks() })
  afterEach(() => vi.unstubAllGlobals())
  it('keeps Manual as default and makes no extension or localhost request until explicit selection', () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    expect(screen.getByRole('radio', { name: 'Manual' })).toBeChecked()
    expect(transport.start).not.toHaveBeenCalled()
    emit({ status: 'song-detected', media: youtubePlaying })
    expect(screen.queryByRole('heading', { name: youtubePlaying.title })).not.toBeInTheDocument()
    chooseExtension()
    expect(transport.start).toHaveBeenCalledOnce()
    expect(screen.getByRole('radio', { name: 'Browser extension · Optional' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Connect extension' }))
    expect(transport.connect).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('creates non-destructive metadata candidates, ignores position/pause updates and requires explicit preparation', async () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    const active = await loadManual()
    chooseExtension()
    emit({ status: 'song-detected', media: youtubePlaying })
    expect(screen.getByRole('heading', { name: youtubePlaying.title })).toBeInTheDocument()
    expect(screen.getByText('Source: Browser extension · YouTube')).toBeInTheDocument()
    expect(within(active).getByText('My original active lyric')).toBeInTheDocument()
    expect(screen.getByLabelText('LRCLIB track title')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Select suggestion' }))
    emit({ status: 'song-detected', media: positionOnly })
    emit({ status: 'song-detected', media: youtubePaused })
    expect(screen.getByRole('button', { name: 'Suggestion selected' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Prepare lyric search' }))
    expect(screen.getByRole('button', { name: 'Search LRCLIB' })).toHaveFocus()
    expect(screen.getByLabelText('LRCLIB track title')).toHaveValue(youtubePlaying.title)
    expect(fetchMock).not.toHaveBeenCalled()
    emit({ status: 'song-detected', media: changedSong })
    expect(screen.getByRole('heading', { name: changedSong.title })).toBeInTheDocument()
    expect(screen.getByLabelText('LRCLIB track title')).toHaveValue(youtubePlaying.title)
    expect(within(active).getByText('My original active lyric')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('clears disconnected media suggestions while preserving active lyrics and a prepared search snapshot', async () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<App />)
    const active = await loadManual()
    chooseExtension(); emit({ status: 'song-detected', media: youtubePlaying })
    fireEvent.click(screen.getByRole('button', { name: 'Prepare lyric search' }))
    emit({ status: 'installed-disconnected' })
    expect(screen.queryByRole('heading', { name: youtubePlaying.title })).not.toBeInTheDocument()
    expect(screen.getByLabelText('LRCLIB track title')).toHaveValue(youtubePlaying.title)
    expect(within(active).getByText('My original active lyric')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel candidate search' }))
    expect(within(active).getByText('My original active lyric')).toBeInTheDocument()
  })
  it('retains the explicit search → review → selection → confirmation loading path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      id: 161, trackName: 'Confirmed browser result', artistName: 'Self-written artist', duration: 120,
      instrumental: false, syncedLyrics: '[00:00.00]Confirmed original browser lyric',
    }]), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    const active = await loadManual()
    chooseExtension(); emit({ status: 'song-detected', media: youtubePlaying })
    fireEvent.click(screen.getByRole('button', { name: 'Prepare lyric search' }))
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' }))
    await screen.findByRole('article', { name: 'Lyric result: Confirmed browser result' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(within(active).getByText('My original active lyric')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Select lyrics' }))
    expect(within(active).getByText('My original active lyric')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm replacement' }))
    expect(within(active).getByText('Confirmed original browser lyric')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('switches back to unchanged manual/Windows controls without contacting the Windows endpoint', () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock)
    render(<App />); chooseExtension()
    fireEvent.click(screen.getByRole('radio', { name: 'Windows companion · Optional' }))
    expect(screen.getByLabelText('Companion token')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connect companion' })).toBeInTheDocument()
    expect(transport.stop).toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Manual' }))
    expect(screen.getByRole('radio', { name: 'Manual' })).toBeChecked()
    expect(screen.queryByLabelText('Companion token')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load pasted text' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load local file' })).toBeInTheDocument()
  })
  it('keeps a noisy browser title visible and only prepares normalized search text without requesting lyrics', async () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock)
    const media = { ...youtubePlaying, title: 'インソムニア (INSOMNIA) – Eve Music Video', artist: 'Eve' }
    render(<App />)
    const active = await loadManual()
    chooseExtension(); emit({ status: 'song-detected', media })
    expect(screen.getByRole('heading', { name: media.title })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Prepare lyric search' }))
    expect(screen.getByLabelText('LRCLIB track title')).toHaveValue('インソムニア (INSOMNIA)')
    expect(screen.getByRole('heading', { name: media.title })).toBeInTheDocument()
    expect(within(active).getByText('My original active lyric')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

})
