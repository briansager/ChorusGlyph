import { BrowserPlaybackClock } from '../domain/now-playing/playback-clock'
import { youtubePlaying } from './browser-extension-fixtures'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ManualTimer } from '../domain/now-playing/manual-timer'
import { SyncedLyrics } from '../features/synced-lyrics/SyncedLyrics'

const lines = [
  { id: 'one', text: 'First original line', startTime: 0, endTime: 2 },
  { id: 'two', text: 'Second original line', startTime: 2 },
]

describe('SyncedLyrics', () => {
  it('renders all lines and highlights the active line', () => {
    const timer = new ManualTimer(() => 0)
    timer.seek(2.25)

    render(<SyncedLyrics lines={lines} timer={timer} />)

    expect(screen.getByText('First original line')).toBeInTheDocument()
    expect(screen.getByText('Second original line')).toBeInTheDocument()
    expect(screen.getByText('Second original line')).toHaveAttribute('data-active', 'true')
    expect(screen.getByLabelText('Current timer position')).toHaveTextContent('2.25s')
  })

  it('delays line activation with a positive offset without changing timer position', () => {
    const timer = new ManualTimer(() => 0)
    timer.seek(2.25)

    render(<SyncedLyrics lines={lines} timer={timer} timingOffset={0.5} />)

    expect(screen.getByText('First original line')).toHaveAttribute('data-active', 'true')
    expect(screen.getByLabelText('Current timer position')).toHaveTextContent('2.25s')
  })

  it('advances line activation with a negative offset', () => {
    const timer = new ManualTimer(() => 0)
    timer.seek(1.75)

    render(<SyncedLyrics lines={lines} timer={timer} timingOffset={-0.5} />)

    expect(screen.getByText('Second original line')).toHaveAttribute('data-active', 'true')
  })

  it('resets the timing offset to zero', () => {
    const onTimingOffsetChange = vi.fn()

    render(
      <SyncedLyrics
        lines={lines}
        timingOffset={0.5}
        onTimingOffsetChange={onTimingOffsetChange}
      />,
    )

    expect(screen.getByLabelText('Timing offset')).toHaveValue('0.5')
    expect(screen.getByLabelText('Timing offset').closest('div')).toHaveTextContent('+0.50s')
    fireEvent.click(screen.getByRole('button', { name: 'Reset offset' }))
    expect(onTimingOffsetChange).toHaveBeenCalledWith(0)
  })

  it('provides play, pause, and reset controls', () => {
    render(<SyncedLyrics lines={lines} timer={new ManualTimer(() => 0)} />)

    expect(screen.getByRole('button', { name: 'Start lyric preview' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restart preview' })).toBeInTheDocument()
  })

  it('allows selecting Azure Thai and shows conversion errors clearly', () => {
    const onProviderChange = vi.fn()
    render(
      <SyncedLyrics
        lines={[{ id: 'thai', text: 'สวัสดีตอนเช้า', startTime: 0 }]}
        romanizationProviderId="japanese-kuroshiro"
        romanizationOptions={[
          { id: 'japanese-kuroshiro', displayName: 'Kuroshiro + Kuromoji' },
          { id: 'azure-transliteration', displayName: 'Azure Transliteration — Thai' },
        ]}
        onRomanizationProviderChange={onProviderChange}
        onRomanize={() => undefined}
        romanizationError="Azure transliteration proxy returned HTTP 403."
      />,
    )

    fireEvent.change(screen.getByRole('combobox', { name: 'Reading language' }), {
      target: { value: 'azure-transliteration' },
    })
    expect(onProviderChange).toHaveBeenCalledWith('azure-transliteration')
    expect(screen.getByRole('option', { name: 'Thai — Azure Transliteration' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('HTTP 403')
  })

  it('edits, saves, clears, and preserves a reading separately from the original lyric', async () => {
    const onOverrideChange = vi.fn()
    render(
      <SyncedLyrics
        lines={[{ id: 'thai', text: 'สวัสดีตอนเช้า', startTime: 0 }]}
        romanizedLines={{ thai: 'Sawatdi ton chao' }}
        onReadingOverrideChange={onOverrideChange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit reading' }))
    const input = screen.getByRole('textbox', { name: 'Edit reading for สวัสดีตอนเช้า' })
    fireEvent.change(input, { target: { value: 'Sawasdi ton chao' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save reading' }))

    expect(onOverrideChange).toHaveBeenCalledWith('thai', 'Sawasdi ton chao')
    expect(screen.getByText('สวัสดีตอนเช้า')).toBeInTheDocument()
    expect(screen.getByText('Sawatdi ton chao')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit reading' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear edit' }))
    expect(onOverrideChange).toHaveBeenLastCalledWith('thai', '')
  })
  it('synchronizes valid numeric offsets and rejects incomplete, out-of-range, and off-step entry', () => {
    const change = vi.fn()
    const { rerender } = render(<SyncedLyrics lines={lines} timingOffset={0.5} onTimingOffsetChange={change} />)
    const numeric = screen.getByRole('spinbutton', { name: 'Offset (seconds)' })
    fireEvent.change(numeric, { target: { value: '-1.25' } })
    expect(change).toHaveBeenLastCalledWith(-1.25)
    change.mockClear()
    for (const value of ['', '6', '0.333', '0.03']) {
      fireEvent.change(numeric, { target: { value } })
      expect(numeric).toHaveAttribute('aria-invalid', 'true')
      expect(change).not.toHaveBeenCalled()
    }
    fireEvent.blur(numeric)
    expect(numeric).toHaveValue(0.5)
    rerender(<SyncedLyrics lines={lines} timingOffset={1.15} onTimingOffsetChange={change} />)
    expect(numeric).toHaveValue(1.15)
    expect(screen.getByRole('slider')).toHaveValue('1.15')
  })

  it('keeps the timestamp out of live announcements and describes preview effects', () => {
    render(<SyncedLyrics lines={lines} timer={new ManualTimer(() => 0)} />)
    expect(screen.getByLabelText('Current timer position')).toHaveAttribute('aria-live', 'off')
    fireEvent.click(screen.getByRole('button', { name: 'Start lyric preview' }))
    expect(screen.getByRole('button', { name: 'Pause lyric preview' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restart preview' }))
    expect(screen.getByRole('button', { name: 'Start lyric preview' })).toBeInTheDocument()
  })

  it('uses browser position minus the existing offset and exposes unsynchronized untimed state', () => {
    const document = { sourceId: 'paste-text', lines }
    const clock = new BrowserPlaybackClock(() => 0, () => 10000)
    clock.bind(document, { status: 'song-detected', media: { ...youtubePlaying, position: 2.25 }, sample: { session: 'content', revision: 1, observedAt: 10000 } })
    const { rerender } = render(<SyncedLyrics lines={lines} document={document} playbackClock={clock} timingOffset={0.5} />)
    expect(screen.getByText('First original line')).toHaveAttribute('data-active', 'true')
    expect(screen.getByLabelText('Current timer position')).toHaveTextContent('2.25s')
    expect(screen.getByRole('button', { name: 'Start lyric preview' })).toBeDisabled()
    rerender(<SyncedLyrics lines={[]} document={{ sourceId: 'untimed', lines: [] }} playbackClock={clock} />)
    expect(screen.getByText('Manual timing · Unsynchronized lyrics')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Follow browser timing' })).not.toBeInTheDocument()
  })

})


describe('18A reading display', () => {
  it('recovers exact raw output, retains verbatim local edits, and edits the effective reading in either mode', () => {
    const save = vi.fn(), local = 'My  Cafe\u0301 reading!'
    const props = { lines, romanizedLines: { one: local, two: 'asagakuru' }, providerRomanizedLines: { one: 'aoiasa', two: 'asagakuru' }, readableLines: { one: 'aoi asa', two: 'asa ga kuru' }, editedLines: { one: true }, onReadingOverrideChange: save }
    const { container } = render(<SyncedLyrics {...props} />)
    expect(container.querySelector('.active-reading')?.textContent).toBe(local)
    expect(screen.getByText('asa ga kuru')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Active lyrics reading display'), { target: { value: 'raw' } })
    expect(screen.getByText('aoiasa')).toBeInTheDocument()
    expect(screen.getByText('asagakuru')).toBeInTheDocument()
    expect(screen.getByText('Raw provider output · local edit retained')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit reading' })[0])
    expect(screen.getByLabelText('Edit reading for First original line')).toHaveValue(local)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.change(screen.getByLabelText('Active lyrics reading display'), { target: { value: 'readable' } })
    expect(container.querySelector('.active-reading')?.textContent).toBe(local)
    expect(save).not.toHaveBeenCalled()
  })
  it('never labels a restored edit without a provider result as raw provider output', () => {
    render(<SyncedLyrics lines={lines} romanizedLines={{ one: 'Local  reading' }} editedLines={{ one: true }} />)
    fireEvent.change(screen.getByLabelText('Active lyrics reading display'), { target: { value: 'raw' } })
    expect(screen.getByText('Local edit · raw provider output unavailable')).toBeInTheDocument()
    expect(screen.getByText('Local reading')).toBeInTheDocument()
  })
})


describe('visible romanization generation', () => {
  const options = [
    { id: 'japanese-kuroshiro', displayName: 'Kuroshiro + Kuromoji' },
    { id: 'chinese-pinyin-pro', displayName: 'Pinyin Pro' },
  ]
  it('keeps generation and language selection outside disclosures, separate from display, and waits for an explicit click', () => {
    const generate = vi.fn(), choose = vi.fn(), original = structuredClone(lines)
    const { container } = render(<SyncedLyrics lines={lines} onRomanize={generate} romanizationProviderId="japanese-kuroshiro" romanizationOptions={options} onRomanizationProviderChange={choose} />)
    const action = screen.getByRole('button', { name: 'Romanize' })
    const language = screen.getByLabelText('Reading language')
    expect(action).toBeVisible(); expect(action.closest('details')).toBeNull()
    expect(language).toBeVisible(); expect(language.closest('details')).toBeNull()
    expect(container.querySelector('.reading-settings')).not.toHaveAttribute('open')
    expect(action.compareDocumentPosition(container.querySelector('.lyric-rows')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(generate).not.toHaveBeenCalled()
    fireEvent.change(language, { target: { value: 'chinese-pinyin-pro' } })
    expect(choose).toHaveBeenCalledWith('chinese-pinyin-pro'); expect(generate).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Active lyrics reading display'), { target: { value: 'raw' } })
    expect(generate).not.toHaveBeenCalled()
    fireEvent.click(action); expect(generate).toHaveBeenCalledTimes(1)
    expect(lines).toEqual(original)
  })
  it('keeps loading, retry and existing edited readings clear without automatic generation', () => {
    const generate = vi.fn()
    const props = { lines, onRomanize: generate, romanizedLines: { one: 'My  local reading' }, editedLines: { one: true } }
    const { rerender, container } = render(<SyncedLyrics {...props} isRomanizing />)
    const busy = screen.getByRole('button', { name: 'Romanizing…' })
    expect(busy).toBeDisabled(); expect(busy).toHaveAttribute('aria-busy', 'true')
    fireEvent.click(busy); expect(generate).not.toHaveBeenCalled()
    rerender(<SyncedLyrics {...props} romanizationError="Reading generation failed. Try again." />)
    const retry = screen.getByRole('button', { name: 'Retry romanization' })
    expect(retry).toBeVisible(); expect(retry.closest('details')).toBeNull()
    expect(retry).toHaveAttribute('aria-describedby', 'romanization-error')
    expect(screen.getByRole('alert')).toHaveTextContent('Reading generation failed')
    expect(container.querySelector('.active-reading')?.textContent).toBe('My  local reading')
    expect(screen.getByText('Readings available')).toBeInTheDocument()
    expect(generate).not.toHaveBeenCalled()
    fireEvent.click(retry); expect(generate).toHaveBeenCalledTimes(1)
    rerender(<SyncedLyrics {...props} />)
    expect(screen.getByRole('button', { name: 'Romanize' })).toBeEnabled()
    expect(generate).toHaveBeenCalledTimes(1)
  })
  it('keeps the empty starting point free of a disabled generation toolbar', () => {
    render(<SyncedLyrics lines={[]} onRomanize={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Romanize' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Romanize', hidden: true })).toBeDisabled()
    expect(screen.getByRole('heading', { name: 'No lyrics yet' })).toBeInTheDocument()
  })
})


describe('19A timing controls', () => {
  it('keeps disabled Follow explained and opens only the existing connection tools on explicit action', () => {
    const open = vi.fn(), follow = vi.fn()
    render(<SyncedLyrics lines={lines} onFollowBrowserTiming={follow} onBrowserConnection={open} onRomanize={() => {}} />)
    const action = screen.getByRole('button', { name: 'Follow browser timing' })
    expect(action).toBeDisabled(); expect(action.closest('details')).toBeNull()
    expect(screen.getByText('Choose Browser extension in Song connection to follow YouTube.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Romanize' })).toBeVisible()
    expect(open).not.toHaveBeenCalled(); expect(follow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Browser connection' }))
    expect(open).toHaveBeenCalledOnce(); expect(follow).not.toHaveBeenCalled()
  })
  it('retains the associated title and corrections, moves keyboard focus on explicit timing actions, and keeps ticks outside live status', () => {
    let elapsed = 0
    const doc = { sourceId: 'paste-text', lines }, clock = new BrowserPlaybackClock(() => elapsed, () => 10000 + elapsed)
    let status = { status: 'song-detected' as const, media: { ...youtubePlaying, position: 2.25 }, sample: { session: 'fixture', revision: 1, observedAt: 10000 } }
    let renderAgain = () => {}
    const follow = vi.fn(() => { clock.bind(doc, status); renderAgain() })
    const manual = vi.fn(() => { clock.stop(); renderAgain() })
    const workspace = () => <SyncedLyrics document={doc} lines={lines} playbackClock={clock} browserStatus={status} onFollowBrowserTiming={follow} onManualTiming={manual} romanizedLines={{ one: 'My  local reading' }} editedLines={{ one: true }} timingOffset={0.5} />
    vi.spyOn(Date, 'now').mockImplementation(() => 10000 + elapsed)
    const result = render(workspace()); renderAgain = () => result.rerender(workspace())
    try {
      const button = screen.getByRole('button', { name: 'Follow browser timing' }); button.focus(); fireEvent.click(button)
      expect(screen.getByRole('button', { name: 'Use manual timing' })).toHaveFocus()
      expect(screen.getByText('Associated YouTube: ' + youtubePlaying.title)).toBeInTheDocument()
      const live = result.container.querySelector('.timing-state [role="status"]')!
      expect(live).toHaveTextContent('Following browser playback')
      elapsed += 500; renderAgain()
      expect(result.container.querySelector('.timing-state [role="status"]')).toBe(live)
      expect(live).toHaveTextContent('Following browser playback')
      expect(screen.getByLabelText('Current timer position')).toHaveAttribute('aria-live', 'off')
      status = { ...status, media: { ...status.media, playbackState: 'paused', advancing: false }, sample: { ...status.sample, revision: 2, observedAt: 10500 } }
      clock.observe(status); renderAgain(); expect(live).toHaveTextContent('Playback paused')
      expect(screen.getByText('First original line')).toHaveAttribute('data-active', 'true')
      expect(result.container.querySelector('.active-reading')?.textContent).toBe('My  local reading')
      const back = screen.getByRole('button', { name: 'Use manual timing' }); back.focus(); fireEvent.click(back)
      expect(screen.getByRole('button', { name: 'Follow browser timing' })).toHaveFocus()
      expect(live).toHaveTextContent('Manual timing'); expect(clock.getAssociatedTitle()).toBeUndefined()
    } finally { vi.restoreAllMocks() }
  })
  it('does not enable a cached stale sample or imply that fresh detection has bound the document', () => {
    const follow = vi.fn(), clock = new BrowserPlaybackClock()
    const status = { status: 'song-detected' as const, media: youtubePlaying, sample: { session: 'fixture', revision: 1, observedAt: Date.now() - 6000 } }
    const { rerender } = render(<SyncedLyrics lines={lines} playbackClock={clock} browserStatus={status} onFollowBrowserTiming={follow} />)
    expect(screen.getByRole('button', { name: 'Follow browser timing' })).toBeDisabled()
    expect(screen.getByText('Waiting for fresh YouTube playback data.')).toBeInTheDocument()
    rerender(<SyncedLyrics lines={lines} playbackClock={clock} browserStatus={{ ...status, sample: { ...status.sample, observedAt: Date.now() } }} onFollowBrowserTiming={follow} />)
    expect(screen.getByRole('button', { name: 'Follow browser timing' })).toBeEnabled()
    expect(screen.getByText('Manual timing', { exact: true })).toBeInTheDocument()
    expect(follow).not.toHaveBeenCalled(); expect(clock.getView().following).toBe(false)
  })
})
