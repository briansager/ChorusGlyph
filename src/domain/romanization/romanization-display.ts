import type { RomanizationInput } from './romanization-types'
import type { RomanizerProvider } from './romanizer-provider'

/** A display sidecar may change ASCII separators only; raw provider text is never replaced. */
export function validatedReadableText(raw: unknown, candidate: unknown): string | undefined {
  if (typeof raw !== 'string' || typeof candidate !== 'string') return undefined
  return raw.replaceAll(' ', '') === candidate.replaceAll(' ', '') ? candidate : undefined
}

export function displayRomanization(raw: unknown, candidate?: unknown): string {
  return validatedReadableText(raw, candidate) ?? (typeof raw === 'string' ? raw : '')
}

/** Runs only during an explicit generation/comparison action, including legacy cache hits. */
export async function prepareReadableText(provider: RomanizerProvider, input: RomanizationInput, raw: string, cached?: unknown): Promise<string | undefined> {
  const saved = validatedReadableText(raw, cached)
  if (saved !== undefined) return saved
  try {
    return validatedReadableText(raw, await provider.formatForDisplay?.(input, raw))
  } catch {
    return undefined
  }
}

/**
 * Both Kuroshiro modes convert the FULL line using the same patched token pipeline.
 * Align monotonically, allowing only spaces inserted by its native spaced mode.
 * No substring search, separate token romanization, or reconstructed readings.
 */
export function formatJapaneseDisplay(source: unknown, raw: unknown, spaced: unknown, tokens: unknown): string | undefined {
  if (typeof source !== 'string' || !source.trim() || typeof raw !== 'string' || typeof spaced !== 'string' || !Array.isArray(tokens) || !tokens.length) return undefined
  // Mixed scripts, decomposed kana and dictionary names need stronger alignment than this slice provides.
  if (!/^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{P}\sー]+$/u.test(source) || /\p{M}/u.test(source)) return undefined
  let reconstructed = ''
  for (const token of tokens) {
    if (!token || typeof token.surface_form !== 'string' || !token.surface_form || token.pos_detail_1 === '固有名詞') return undefined
    if (token.verbose?.word_type === 'UNKNOWN' && /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(token.surface_form)) return undefined
    reconstructed += token.surface_form
  }
  if (reconstructed !== source) return undefined
  const boundaries = new Set<number>()
  let cursor = 0
  for (const character of spaced) {
    if (raw.slice(cursor, cursor + character.length) === character) cursor += character.length
    else if (character === ' ') {
      // Do not move punctuation, separate digits, touch existing whitespace, or split a combining sequence.
      if (/\p{L}/u.test(raw[cursor - 1] ?? '') && /\p{L}/u.test(raw[cursor] ?? '')) boundaries.add(cursor)
    } else return undefined
  }
  if (cursor !== raw.length) return undefined
  const readable = raw.split('').map((character, index) => (boundaries.has(index) ? ' ' : '') + character).join('')
  return readable !== raw ? validatedReadableText(raw, readable) : undefined
}

type ChineseAlignedPart = { origin: string; result: string; isZh: boolean }

/** pinyin-pro's full-line `all` results must reconstruct BOTH the exact source and raw string. */
export function formatChineseDisplay(source: unknown, raw: unknown, parts: unknown): string | undefined {
  if (typeof source !== 'string' || !source.trim() || typeof raw !== 'string' || !Array.isArray(parts) || !parts.length) return undefined
  const aligned: ChineseAlignedPart[] = []
  for (const part of parts) {
    if (!part || typeof part.origin !== 'string' || !part.origin || typeof part.result !== 'string' || typeof part.isZh !== 'boolean') return undefined
    if (!part.isZh && part.result !== part.origin) return undefined
    if (part.isZh && (!/^\p{Script=Han}$/u.test(part.origin) || !part.result || /\s/u.test(part.result))) return undefined
    aligned.push(part)
  }
  if (aligned.map(part => part.origin).join('') !== source || aligned.map(part => part.result).join(' ') !== raw) return undefined
  let readable = ''
  for (let index = 0; index < aligned.length; index++) {
    const previous = aligned[index - 1], current = aligned[index]
    if (previous?.isZh && /^\p{M}/u.test(current.origin)) return undefined
    // Preserve complete non-Han source runs, including intentional spaces, punctuation, digits and marks.
    const wordTransition = previous && ((previous.isZh && /^[\p{L}\p{N}]/u.test(current.origin)) || (current.isZh && /[\p{L}\p{N}\p{M}]$/u.test(previous.origin)))
    if (previous && ((previous.isZh && current.isZh) || wordTransition)) readable += ' '
    readable += current.result
  }
  return readable !== raw ? validatedReadableText(raw, readable) : undefined
}
