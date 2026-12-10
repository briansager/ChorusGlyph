import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BrowserExtensionPanel } from '../features/now-playing/BrowserExtensionPanel'
import { WindowsCompanionPanel } from '../features/now-playing/WindowsCompanionPanel'
import { WindowsCompanionSource } from '../domain/now-playing/windows-companion-source'
import { BrowserExtensionSource } from '../domain/now-playing/browser-extension-source'
import { fakeWindow, youtubePlaying } from './browser-extension-fixtures'
describe('optional extension source controls', () => {
  it('shows explicit connection actions and browser-only limitations', () => {
    const source = new BrowserExtensionSource(fakeWindow().windowRef)
    const connect = vi.spyOn(source, 'connect').mockImplementation(() => {})
    const start = vi.spyOn(source, 'start').mockImplementation(() => {})
    render(<BrowserExtensionPanel source={source} status={{ status: 'not-installed' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Extension not installed')
    expect(screen.getByText(/No Spotify desktop, VLC, games/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Connect extension' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check extension' }))
    expect(connect).toHaveBeenCalledOnce()
    expect(start).toHaveBeenCalledOnce()
  })
  it('shows all honest status labels and labels YouTube artist metadata as a channel', () => {
    const source = new BrowserExtensionSource(fakeWindow().windowRef)
    const { rerender } = render(<BrowserExtensionPanel source={source} status={{ status: 'installed-disconnected' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Extension installed but disconnected')
    for (const [status,label] of [['no-media','No supported media detected'],['unsupported-page','Unsupported page']] as const) {
      rerender(<BrowserExtensionPanel source={source} status={{ status }} />)
      expect(screen.getByRole('status')).toHaveTextContent(label)
    }
    rerender(<BrowserExtensionPanel source={source} status={{ status: 'song-detected', media: youtubePlaying }} />)
    expect(screen.getByText('Channel: Original Demo Channel')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Song detected')
    source.dispose()
  })
  it('distinguishes connected ambiguity from detected media without guessing or connecting automatically', () => {
    const source = new BrowserExtensionSource(fakeWindow().windowRef)
    const connect = vi.spyOn(source, 'connect').mockImplementation(() => {})
    render(<BrowserExtensionPanel source={source} status={{ status: 'selection-required' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Connected · Choose a YouTube tab')
    expect(screen.getByText(/Play only the intended YouTube tab/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect extension' })).toBeEnabled()
    expect(connect).not.toHaveBeenCalled()
    expect(screen.queryByText(youtubePlaying.title)).not.toBeInTheDocument()
    source.dispose()
  })
  it('adds a third radio without contacting the Windows companion or changing the Manual default', () => {
    const fetchFn = vi.fn<typeof fetch>(), choose = vi.fn()
    render(<WindowsCompanionPanel source={new WindowsCompanionSource({ fetchFn })} browserExtension={{ selected: false, onSelect: choose, panel: null }} />)
    expect(screen.getByRole('radio', { name: 'Manual' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Browser extension · Optional' }))
    expect(choose).toHaveBeenCalledOnce()
    expect(fetchFn).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Windows companion · Optional' }))
    expect(screen.getByLabelText('Companion token')).toBeInTheDocument()
    expect(fetchFn).not.toHaveBeenCalled()
  })
})
