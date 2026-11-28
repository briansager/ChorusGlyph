import type { LrclibSearch } from './lrclib-types'

// Search text only. Never write these transformations back to a detected candidate.
const spacing = (value?: string | null) => (value ?? '').normalize('NFKC')
  .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim()
const basicUpload = '(?:(?:official\\s+)?(?:music\\s+video|lyrics?\\s+video|visuali[sz]er)|official\\s+(?:video|audio)|full\\s+video|mv|hd|4k)'
const basicLabel = new RegExp('^' + basicUpload + '$', 'i')
const musicalVersion = /\b(?:live|remix|acoustic|instrumental|karaoke|radio\s+edit|extended\s+mix|ost|version|session|edit|mix|edition|recording|demo|cover|take|arrangement|feat\.?|featuring)\b/i
const bracketedText = /\(([^()]*)\)|\[([^\[\]]*)\]|【([^【】]*)】/gu
const key = (value: string) => spacing(value).toLowerCase()

export function normalizeSearchArtist(value?: string | null): string { return spacing(value) }
function uploadLabel(value: string): boolean {
  const label = spacing(value).replace(/^(?:hd|4k)\s+/i, '').replace(/\s+(?:hd|4k)$/i, '')
  return basicLabel.test(label) || /^short film with\s+\S.+$/i.test(label) ||
    /^(?:watch (?:the )?(?:official )?(?:music )?video|out now|stream now|youtube premiere)(?: on youtube)?$/i.test(label)
}
function uploaderLabel(value: string, artist: string): boolean {
  if (musicalVersion.test(value)) return false
  // A supplied channel/artist can be removed only as a whole separated suffix.
  if (artist && key(value) === key(artist)) return true
  // The explicit upload label disambiguates this bounded uploader suffix.
  return /^.{1,80}\s+(?:official\s+)?(?:music video|lyrics? video|mv)$/iu.test(value)
}
export function normalizeSearchTitle(value?: string | null, artist?: string | null): string {
  let title = spacing(value)
  if (/^https?:\/\//i.test(title)) return ''
  const channel = spacing(artist)
  for (;;) {
    const before = title
    title = title.replace(bracketedText, (annotation, round: string | undefined, square: string | undefined, corner: string | undefined) =>
      uploadLabel(round ?? square ?? corner ?? '') ? ' ' : annotation).replace(/\s+/g, ' ').trim()
    const suffix = title.match(/^(.*)\s+(?:-|\|)\s+(.+)$/u)
    if (suffix && (uploadLabel(suffix[2]) || uploaderLabel(suffix[2], channel))) title = suffix[1].trim()
    else title = title.replace(new RegExp('\\s+' + basicUpload + '$', 'i'), '').trim()
    if (before === title) break
  }
  if (uploadLabel(title) || !/[\p{L}\p{N}]/u.test(title)) return ''
  return title
}

/** Only remove a Latin translation annotation when the title also has CJK text.
 * Version/feature annotations and all other text remain intact. */
function withoutTranslation(title: string): string {
  if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(title)) return title
  return title.replace(/\s*\(([^()]*)\)/gu, (annotation, inner: string) =>
    /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u.test(inner) && /\p{Script=Latin}/u.test(inner) && !musicalVersion.test(inner) ? '' : annotation)
    .replace(/\s+/g, ' ').trim()
}
/** At most three distinct queries. Missing artists are never inferred. */
export function buildLrclibSearchPlan(title?: string | null, artist?: string | null): LrclibSearch[] {
  const trackName = normalizeSearchTitle(title, artist)
  if (!trackName) return []
  const artistName = normalizeSearchArtist(artist)
  const plan: LrclibSearch[] = [{ trackName, artistName }]
  const shorter = withoutTranslation(trackName)
  if (shorter && shorter !== trackName) plan.push({ trackName: shorter, artistName })
  // A browser channel may not be the performer. Keep the title; omit only this constraint.
  if (artistName) plan.push({ trackName, artistName: '' })
  return plan.slice(0, 3)
}
