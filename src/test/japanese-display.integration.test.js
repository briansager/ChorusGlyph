// @vitest-environment node
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { JapaneseRomanizerProvider } from '../domain/romanization/japanese-romanizer'

// Real installed CJS engines use the same normal/spaced pipeline as the browser entry.
// Load the repository dictionary from disk, with no browser transport or remote service.
const require = createRequire(import.meta.url)
const Kuroshiro = require('kuroshiro')
const Analyzer = require('kuroshiro-analyzer-kuromoji')
const provider = new JapaneseRomanizerProvider({
  createConverter: () => new Kuroshiro(),
  createAnalyzer: () => new Analyzer({ dictPath: fileURLToPath(new URL('../../public/dict/', import.meta.url)) }),
})
describe('installed Japanese full-line display alignment', () => {
  it.each([
    ['青い朝が来る', 'aoiasagakuru', 'aoi asa ga kuru'],
    ['明日も歌おう', 'ashitamoutaō', 'ashita mo utaō'],
    ['走って行こう、また会おう！', 'hashitteikō,mataaō!', 'hashitte ikō,mata aō!'],
    ['コーヒーとコンピューター', 'kōhītokonpyūtā', 'kōhī to konpyūtā'],
    ['朝朝の光', 'asaasanohikari', 'asa asa no hikari'],
    ['青い  朝が来る', 'aoi  asagakuru', 'aoi  asa ga kuru'],
  ])('preserves full-line readings while spacing %s', async (text, raw, readable) => {
    const result = await provider.romanize({ text })
    expect(result.originalText).toBe(text)
    expect(result.romanizedText).toBe(raw)
    expect(result.readableText).toBe(readable)
  })
  it('leaves an already-spaced reading exactly intact', async () => {
    const result = await provider.romanize({ text: '青い 朝 が 来る' })
    expect(result.romanizedText).toBe('aoi asa ga kuru')
    expect(result.readableText).toBeUndefined()
  })
  it.each(['東京の太郎とコーヒー', 'Hello朝123', 'か\u3099くせい'])('leaves uncertain names/mixed/decomposed text unchanged: %s', async text => {
    const result = await provider.romanize({ text })
    expect(result.readableText).toBeUndefined()
    expect(result.originalText).toBe(text)
  })
  it('formats a legacy cached raw value without changing its contextual reading', async () => {
    expect(await provider.formatForDisplay({ text: '明日も歌おう' }, 'ashitamoutaō')).toBe('ashita mo utaō')
    expect(await provider.formatForDisplay({ text: '明日も歌おう' }, 'ashitamoutaou')).toBeUndefined()
  })
})
