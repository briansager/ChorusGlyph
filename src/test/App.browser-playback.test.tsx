import { JapaneseRomanizerProvider } from '../domain/romanization/japanese-romanizer'
import { IndexedDbRomanizationCache } from '../domain/romanization/indexeddb-romanization-cache'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installBackground } from '../../extension/src/background-core'
import { installChorusBridge } from '../../extension/src/chorus-bridge'
import { fakeChrome, fakeWindow, mediaPacket, youtubePlaying, changedSong, APP_ORIGIN, youtubeUrl } from './browser-extension-fixtures'
import type { BrowserMedia } from '../domain/now-playing/browser-extension-protocol'
const transport = vi.hoisted(() => ({ windowRef: undefined as Window | undefined }))
// Inject only the window transport; retain the real frontend adapter and all validation.
vi.mock('../domain/now-playing/browser-extension-source', async importOriginal => {
  const original = await importOriginal<typeof import('../domain/now-playing/browser-extension-source')>()
  return { ...original, BrowserExtensionSource: class extends original.BrowserExtensionSource {
    constructor() { super(transport.windowRef) }
  } }
})
import { App } from '../app/App'
const advance = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const active = () => screen.getByRole('region', { name: 'Synchronized lyrics' })
async function paste(text = '[00:00.00]Original first line\n[00:01.00]Original second line\n[00:10.00]Original third line') {
  fireEvent.click(screen.getByRole('button', { name: 'Load lyrics' }))
  fireEvent.change(screen.getByLabelText('Timed LRC text'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' })); await advance()
}
async function connect() {
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Browser extension · Optional' })); await advance()
  fireEvent.click(screen.getByRole('button', { name: 'Connect extension' })); await advance()
}
describe('browser metadata → worker → bridge → adapter → workspace clock', () => {
  let api: ReturnType<typeof fakeChrome>
  let media: BrowserMedia
  let cleanup: () => void
  let fetchMock: ReturnType<typeof vi.fn>
  beforeEach(() => {
    vi.useFakeTimers(); fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock)
    api = fakeChrome(); const win = fakeWindow(); transport.windowRef = win.windowRef
    let revision = 0, instance = 0, identity = youtubePlaying.mediaIdentity
    media = { ...youtubePlaying, position: 0 }
    api.tabs.query.mockImplementation(async q => q.url ? [{ id: 1, url: 'https://www.youtube.com/watch?v=' + media.mediaIdentity.slice('youtube:'.length) }] : [{ id: 99, url: APP_ORIGIN }])
    api.tabs.sendMessage.mockImplementation(async () => {
      if (media.mediaIdentity !== identity) { instance++; identity = media.mediaIdentity }
      return mediaPacket(media, { revision: ++revision, session: instance ? 'fixture-media-' + instance : 'fixture-session' })
    })
    const bg = installBackground(api), disposeBridge = installChorusBridge(api, win.windowRef)
    api.runtime.sendMessage.mockImplementation(message => new Promise(resolve => {
      bg.onMessage(message, { id: api.runtime.id, frameId: 0, tab: { id: 99 }, url: APP_ORIGIN }, resolve)
    }))
    win.raw.postMessage.mockImplementation(message => win.dispatch(message))
    cleanup = () => { disposeBridge(); bg.dispose() }
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })
  it('requires explicit association, advances lyric lines, pauses and stops on a new YouTube song without replacing lyrics or searching', async () => {
    render(<App />); await paste(); await connect()
    expect(within(active()).getByText('Manual timing', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: youtubePlaying.title })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
    expect(within(active()).getByText('Following browser playback', { exact: true })).toBeInTheDocument()
    expect(screen.getByText('Original first line')).toHaveAttribute('data-active', 'true')
    await advance(1100)
    expect(screen.getByText('Original second line')).toHaveAttribute('data-active', 'true')
    media = { ...media, playbackState: 'paused', advancing: false, position: 1.2 }
    await advance(1400)
    expect(within(active()).getByText('Playback paused', { exact: true })).toBeInTheDocument()
    const position = screen.getByLabelText('Current timer position').textContent
    await advance(500)
    expect(screen.getByLabelText('Current timer position')).toHaveTextContent(position!)
    media = { ...changedSong, position: 0 }; await advance(2000)
    expect(within(active()).getByText('Timing association ended')).toBeInTheDocument()
    expect(screen.getByText('Original second line')).toHaveAttribute('data-active', 'false')
    expect(screen.getByText('Original first line')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('clears the old line immediately on a seek sample and detaches on document replacement', async () => {
    render(<App />); await paste(); await connect()
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' })); await advance(1100)
    media = { ...media, seeking: true, position: 10 }; await advance(1400)
    expect(within(active()).getByText('Waiting for fresh playback data')).toBeInTheDocument()
    expect(screen.getByText('Original second line')).toHaveAttribute('data-active', 'false')
    media = { ...media, seeking: false }; await advance(2500)
    expect(screen.getByText('Original third line')).toHaveAttribute('data-active', 'true')
    await paste('[00:00.00]New explicitly loaded text')
    expect(within(active()).getByText(/These lyrics are not bound/)).toBeInTheDocument()
    expect(screen.getByText('New explicitly loaded text')).toHaveAttribute('data-active', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Use manual timing' }))
    expect(screen.getByRole('button', { name: 'Start lyric preview' })).toBeEnabled()
    expect(within(active()).getByText('Manual timing', { exact: true })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('stops on disconnect, retains lyrics, and leaves default Manual input functional', async () => {
    render(<App />)
    expect(screen.getByRole('radio', { name: /^Manual$/ })).toBeChecked()
    await paste(); await connect()
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect extension' }))
    expect(within(active()).getByText('Browser disconnected', { exact: true })).toBeInTheDocument()
    expect(screen.getByText('Original first line')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /^Manual$/ }))
    expect(screen.getByRole('button', { name: 'Start lyric preview' })).toBeEnabled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it.each(['timed', 'untimed'])('keeps explicit LRCLIB review and confirmation boundaries for %s results while following', async kind => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify([{ id: 171, trackName: youtubePlaying.title, artistName: youtubePlaying.artist, duration: 120, instrumental: false,
      syncedLyrics: kind === 'timed' ? '[00:00.00]Explicitly confirmed result' : null, plainLyrics: 'Original unsynchronized preview text' }]), { status: 200, headers: { 'content-type': 'application/json' } }))
    render(<App />); await paste(); await connect()
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Prepare lyric search' }))
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Search LRCLIB' })); await advance()
    expect(screen.getByText('Original first line')).toBeInTheDocument()
    if (kind === 'untimed') {
      expect(screen.getByRole('button', { name: 'Select lyrics' })).toBeDisabled()
      fireEvent.click(screen.getByText('Preview details'))
      expect(screen.getByText('Original unsynchronized preview text')).toBeInTheDocument()
      expect(within(active()).getByText('Following browser playback', { exact: true })).toBeInTheDocument()
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Select lyrics' }))
      expect(screen.getByText('Original first line')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Confirm replacement' })); await advance()
      expect(screen.getByText('Explicitly confirmed result')).toHaveAttribute('data-active', 'false')
      expect(within(active()).getByText(/These lyrics are not bound/)).toBeInTheDocument()
    }
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('toggles displays while following without rebinding, changing offset/timestamps, romanizing or searching', async () => {
    const readings: Record<string, [string, string]> = { '青い朝が来る': ['aoiasagakuru', 'aoi asa ga kuru'], '明日も歌おう': ['ashitamoutaō', 'ashita mo utaō'] }
    const romanize = vi.spyOn(JapaneseRomanizerProvider.prototype, 'romanize').mockImplementation(async ({ text }) => ({ originalText: text, romanizedText: readings[text][0], readableText: readings[text][1], providerId: 'japanese-kuroshiro', status: 'complete' }))
    const get = vi.spyOn(IndexedDbRomanizationCache.prototype, 'get').mockResolvedValue(undefined)
    const save = vi.spyOn(IndexedDbRomanizationCache.prototype, 'set').mockResolvedValue(undefined)
    const format = vi.spyOn(JapaneseRomanizerProvider.prototype, 'formatForDisplay')
    render(<App />); await paste('[00:00.00]青い朝が来る\n[00:01.00]明日も歌おう'); await connect()
    fireEvent.click(screen.getByText('Timing & reading settings'))
    fireEvent.click(screen.getByRole('button', { name: 'Romanize' })); await advance()
    expect(within(active()).getByText('aoi asa ga kuru')).toBeInTheDocument()
    expect(romanize).toHaveBeenCalledTimes(2)
    const cacheSnapshot = JSON.stringify(save.mock.calls)
    expect(save.mock.calls[0][1].romanizedText).toBe('aoiasagakuru')
    fireEvent.change(screen.getByLabelText('Offset (seconds)'), { target: { value: '0.50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
    const first = within(active()).getByText('青い朝が来る'), second = within(active()).getByText('明日も歌おう')
    await advance(1400)
    expect(first).toHaveAttribute('data-active', 'true')
    await advance(300)
    expect(second).toHaveAttribute('data-active', 'true')
    const before = screen.getByLabelText('Current timer position').textContent
    // Native disclosures retain all mounted feature instances and the current browser association.
    for (const selector of ['#lyric-source-tools > summary', '#connection-tools > summary', '#comparison-tools > summary', '.reading-settings > summary']) {
      const summary = document.querySelector(selector)!
      const wasOpen = summary.parentElement!.hasAttribute('open')
      fireEvent.click(summary); fireEvent.click(summary)
      expect(summary.parentElement!.hasAttribute('open')).toBe(wasOpen)
      expect(second).toHaveAttribute('data-active', 'true')
      expect(within(active()).getByText('Following browser playback', { exact: true })).toBeInTheDocument()
    }

    for (const value of ['raw', 'readable']) {
      fireEvent.change(screen.getByLabelText('Active lyrics reading display'), { target: { value } })
      fireEvent.change(screen.getByLabelText('Comparison reading display'), { target: { value } })
      expect(within(active()).getByText(value === 'raw' ? 'aoiasagakuru' : 'aoi asa ga kuru')).toBeInTheDocument()
      expect(within(active()).getByText('Following browser playback', { exact: true })).toBeInTheDocument()
      expect(second).toHaveAttribute('data-active', 'true')
      expect(first).toHaveAttribute('data-active', 'false')
      expect(screen.getByLabelText('Current timer position').textContent).toBe(before)
      expect(screen.getByLabelText('Offset (seconds)')).toHaveValue(0.5)
    }
    await advance(200)
    expect(second).toHaveAttribute('data-active', 'true')
    expect(romanize).toHaveBeenCalledTimes(2)
    expect(get).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenCalledTimes(2)
    expect(format).not.toHaveBeenCalled()
    expect(JSON.stringify(save.mock.calls)).toBe(cacheSnapshot)
    expect(fetchMock).not.toHaveBeenCalled()
    romanize.mockRestore(); get.mockRestore(); save.mockRestore(); format.mockRestore()
  })

  it('recovers beside the lyrics without silently re-associating after reconnect or song changes, retaining corrections and offsets', async () => {
    const romanize = vi.spyOn(JapaneseRomanizerProvider.prototype, 'romanize').mockResolvedValue({ originalText: '朝の光', romanizedText: 'asanohikari', readableText: 'asa no hikari', providerId: 'japanese-kuroshiro', status: 'complete' })
    try {
      render(<App />); await paste('[00:00.00]朝の光')
      fireEvent.click(screen.getByRole('button', { name: 'Romanize' })); await advance()
      fireEvent.click(screen.getByRole('button', { name: 'Edit reading' }))
      fireEvent.change(screen.getByLabelText('Edit reading for 朝の光'), { target: { value: 'My  local reading' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save reading' })); await advance()
      fireEvent.click(screen.getByText('Timing & reading settings'))
      fireEvent.change(screen.getByLabelText('Offset (seconds)'), { target: { value: '0.50' } })
      await connect()
      fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
      expect(within(active()).getByText('Associated YouTube: ' + youtubePlaying.title)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect extension' }))
      expect(within(active()).getByText('Browser disconnected', { exact: true })).toBeInTheDocument()
      fireEvent.click(document.querySelector('#connection-tools > summary')!)
      fireEvent.click(screen.getByRole('button', { name: 'Connect browser' })); await advance()
      expect(within(active()).getByText('Timing association ended')).toBeInTheDocument()
      expect(within(active()).queryByText(/^Associated YouTube:/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Follow browser timing' })).toBeEnabled()
      fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
      expect(within(active()).getByText('Following browser playback')).toBeInTheDocument()
      media = { ...changedSong, position: 0 }; await advance(2500)
      expect(within(active()).getByText('Timing association ended')).toBeInTheDocument()
      media = { ...youtubePlaying, position: 0 }; await advance(2500)
      expect(within(active()).getByText('Timing association ended')).toBeInTheDocument()
      expect(within(active()).queryByText(/^Associated YouTube:/)).not.toBeInTheDocument()
      expect(document.querySelector('.active-reading')?.textContent).toBe('My  local reading')
      expect(screen.getByLabelText('Offset (seconds)')).toHaveValue(0.5)
      expect(romanize).toHaveBeenCalledTimes(1); expect(fetchMock).not.toHaveBeenCalled()
    } finally { romanize.mockRestore() }
  })
  it('keeps the followed tab paused when a competing tab plays or gains focus, without moving UI focus or scrolling', async () => {
    let counter = 100
    api.tabs.query.mockImplementation(async query => query.url ? [
      { id: 1, url: youtubeUrl, active: false },
      { id: 2, url: youtubeUrl.replace('DemoVideo01','DemoVideo02'), active: true },
    ] : [{ id: 99, url: APP_ORIGIN }])
    let other = { ...changedSong, playbackState: 'paused' as 'paused' | 'playing', position: 60 }
    api.tabs.sendMessage.mockImplementation(async id => mediaPacket(id === 1 ? media : other, { session: id === 1 ? 'primary-tab' : 'other-tab', revision: ++counter }))
    render(<App />); await paste(); await connect()
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
    const display = screen.getByLabelText('Active lyrics reading display'); display.focus()
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    try {
      media = { ...media, playbackState: 'paused', advancing: false, position: 0.75 }
      other = { ...other, playbackState: 'playing' }
      await advance(2500)
      expect(within(active()).getByText('Playback paused')).toBeInTheDocument()
      expect(within(active()).getByText('Associated YouTube: ' + youtubePlaying.title)).toBeInTheDocument()
      expect(screen.getByText('Original first line')).toHaveAttribute('data-active', 'true')
      expect(screen.getByLabelText('Current timer position')).toHaveTextContent('0.75s')
      expect(display).toHaveFocus(); expect(scroll).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled()
      expect(screen.getByRole('checkbox', { name: 'Follow active line' })).not.toBeChecked()
    } finally { scroll.mockRestore() }
  })
  it('expires repeated cached samples, disables stale follow, and requires a new explicit action after Manual recovery', async () => {
    render(<App />); await paste(); await connect()
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
    const held = mediaPacket(media, { revision: 100 })
    api.tabs.sendMessage.mockResolvedValue(held)
    await advance(5200)
    expect(within(active()).getByText('Waiting for fresh playback data')).toBeInTheDocument()
    expect(screen.getByText('Original first line')).toHaveAttribute('data-active', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Use manual timing' }))
    expect(screen.getByRole('button', { name: 'Follow browser timing' })).toBeDisabled()
    api.tabs.sendMessage.mockImplementation(async () => mediaPacket({ ...media, position: 2 }, { revision: 200 }))
    await advance(2300)
    expect(within(active()).getByText('Manual timing', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Follow browser timing' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Follow browser timing' }))
    expect(within(active()).getByText('Following browser playback')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

})
