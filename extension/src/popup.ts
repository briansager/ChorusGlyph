import { chromeApi } from './chrome-api'
import { isRecord, type BrowserMedia } from '../../src/domain/now-playing/browser-extension-protocol'

function formatClock(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '—'
  const safe = Math.floor(seconds)
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

type PopupSnapshot = {
  status?: string
  media?: BrowserMedia
}

const api = chromeApi()
const statusDot = document.getElementById('status-dot')
const statusText = document.getElementById('status-text')
const trackCard = document.getElementById('track-card')
const trackTitle = document.getElementById('track-title')
const trackArtist = document.getElementById('track-artist')
const progressFill = document.getElementById('progress-fill') as HTMLDivElement | null
const timePos = document.getElementById('time-pos')
const timeDur = document.getElementById('time-dur')
const helperNote = document.getElementById('helper-note')

function render(response: unknown) {
  const data = (isRecord(response) ? response : {}) as PopupSnapshot
  const media = data.media
  if (data.status === 'song-detected' && media) {
    const playing = media.playbackState === 'playing'
    if (statusDot) statusDot.dataset.state = playing ? 'playing' : 'paused'
    if (statusText) statusText.textContent = playing ? 'Syncing YouTube playback' : 'YouTube paused'
    if (trackCard) trackCard.hidden = false
    if (trackTitle) trackTitle.textContent = media.title
    if (trackArtist) trackArtist.textContent = media.artist ?? 'YouTube'
    if (timePos) timePos.textContent = formatClock(media.position)
    if (timeDur) timeDur.textContent = formatClock(media.duration)
    if (progressFill) {
      const ratio = media.position !== undefined && media.duration && media.duration > 0
        ? Math.min(100, Math.max(0, (media.position / media.duration) * 100))
        : 0
      progressFill.style.width = `${ratio}%`
    }
    if (helperNote) {
      helperNote.textContent = playing
        ? 'Live timing ready for ChorusGlyph.'
        : 'Resume on YouTube to continue syncing.'
    }
    return
  }
  if (trackCard) trackCard.hidden = true
  if (data.status === 'selection-required') {
    if (statusDot) statusDot.dataset.state = 'warn'
    if (statusText) statusText.textContent = 'Multiple YouTube tabs playing'
    if (helperNote) helperNote.textContent = 'Pause extra YouTube tabs so ChorusGlyph can lock onto one song.'
    return
  }
  if (statusDot) statusDot.dataset.state = 'idle'
  if (statusText) statusText.textContent = 'No YouTube song detected'
  if (helperNote) helperNote.textContent = 'Play a song on youtube.com/watch, then click Connect extension in ChorusGlyph.'
}

async function poll() {
  if (!api?.runtime.id) return
  try {
    const reply = await api.runtime.sendMessage({ type: 'popup-status', version: 2 })
    render(reply)
  } catch {
    render(undefined)
  }
}

void poll()
const timer = setInterval(() => { void poll() }, 1000)
window.addEventListener('unload', () => clearInterval(timer))
