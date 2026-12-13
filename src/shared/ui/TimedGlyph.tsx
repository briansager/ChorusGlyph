import { useId } from 'react'

/** ChorusGlyph brand emblem: obsidian squircle with a luminous mint-cyan Chorus arc, calligraphic glyph spark, and timing node. */
export function TimedGlyph() {
  const id = useId()
  const bgId = `${id}-bg`
  const arcId = `${id}-arc`
  const ringId = `${id}-ring`

  return (
    <svg
      className="timed-glyph"
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#161A23" />
          <stop offset="100%" stopColor="#090B10" />
        </linearGradient>
        <linearGradient id={arcId} x1="6" y1="7" x2="25" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="55%" stopColor="#2DD4BF" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id={ringId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="29" height="29" rx="8.5" fill={`url(#${bgId})`} stroke={`url(#${ringId})`} strokeWidth="1.25" />
      <path
        d="M21.9 9.7A8.6 8.6 0 1 0 21.9 22.3"
        stroke={`url(#${arcId})`}
        strokeWidth="3.15"
        strokeLinecap="round"
      />
      <path
        d="M16 10.7C16.5 13.7 17.9 15.2 21 16C17.9 16.8 16.5 18.3 16 21.3C15.5 18.3 14.1 16.8 11 16C14.1 15.2 15.5 13.7 16 10.7Z"
        fill="#F8FAFC"
      />
      <circle cx="24.1" cy="16" r="1.75" fill="#38BDF8" />
    </svg>
  )
}
