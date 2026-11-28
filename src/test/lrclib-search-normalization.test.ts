import { describe, expect, it } from 'vitest'
import { buildLrclibSearchPlan, normalizeSearchTitle, normalizeSearchArtist } from '../domain/lyrics/lrclib-search-normalization'

describe('LRCLIB search text normalization', () => {
  it.each([
    ['インソムニア (INSOMNIA) – Eve Music Video', 'インソムニア (INSOMNIA)'],
    ['Shelter (Official Video) (Short Film with A-1 Pictures & Crunchyroll)', 'Shelter'],
    ['Song (Live) (Official Audio)', 'Song (Live)'],
    ['Song (Official Video) (Live)', 'Song (Live)'],
    ['【４Ｋ】 Song （Lyrics Video） (Remix)', 'Song (Remix)'],
    ['Song (Remix) [Official Video]', 'Song (Remix)'],
    ['Song (Instrumental) - Official Audio', 'Song (Instrumental)'],
    ['Song feat. Artist (Official Video)', 'Song feat. Artist'],
    ['Song featuring Artist & Friend — Music Video', 'Song featuring Artist & Friend'],
    ['Song (Acoustic) 【MV】', 'Song (Acoustic)'],
    ['Song (Karaoke) - Visualizer', 'Song (Karaoke)'],
    ['Song (Radio Edit) [HD]', 'Song (Radio Edit)'],
    ['Song (Extended Mix) (4K)', 'Song (Extended Mix)'],
    ['Song (Anime OST - Night Version) (Full Video)', 'Song (Anime OST - Night Version)'],
    ['「白雪」（White Snow） — Eve Music Video 【４Ｋ】', '「白雪」(White Snow)'],
    ['Ａ Song ＆ Friend（Official Audio）', 'A Song & Friend'],
    ['Song - Live - Music Video', 'Song - Live'],
    ['Song (Live Music Video)', 'Song (Live Music Video)'],
    ['Official Video Games', 'Official Video Games'],
    ['My MV collection', 'My MV collection'],
    ['Song - YouTube Premiere', 'Song'],
    ['Song — out now on YouTube', 'Song'],
    ['Already clean', 'Already clean'],
    ['Song - Unknown Channel', 'Song - Unknown Channel'],
  ])('cleans only upload labels from %s', (input, expected) => {
    expect(normalizeSearchTitle(input)).toBe(expected)
    expect(normalizeSearchTitle(expected)).toBe(expected)
  })
  it('removes an exact supplied uploader suffix without inferring an artist', () => {
    expect(normalizeSearchTitle('Song — Original Channel', 'Original Channel')).toBe('Song')
    expect(normalizeSearchArtist('  Ｅｖｅ  ')).toBe('Eve')
    expect(buildLrclibSearchPlan('Song (Official Audio)')).toEqual([{ trackName: 'Song', artistName: '' }])
  })
  it.each([undefined, null, '', '   ', '(Official Video)', '[4K]', '---', 'https://www.youtube.com/watch?v=DemoVideo01'])('does not build requests from unusable metadata %s', (title) => {
    expect(buildLrclibSearchPlan(title)).toEqual([])
  })
  it('bounds variants and preserves musical/featuring annotations in every query', () => {
    const input = 'インソムニア (INSOMNIA) (Live) feat. Artist — Eve Music Video'
    expect(buildLrclibSearchPlan(input, 'Eve')).toEqual([
      { trackName: 'インソムニア (INSOMNIA) (Live) feat. Artist', artistName: 'Eve' },
      { trackName: 'インソムニア (Live) feat. Artist', artistName: 'Eve' },
      { trackName: 'インソムニア (INSOMNIA) (Live) feat. Artist', artistName: '' },
    ])
    expect(input).toContain('Eve Music Video')
    expect(buildLrclibSearchPlan('白雪 (Live Session)')).toEqual([{ trackName: '白雪 (Live Session)', artistName: '' }])
  })
})
