import { describe, expect, it, vi } from 'vitest'
import { displayRomanization, formatChineseDisplay, formatJapaneseDisplay, prepareReadableText } from '../domain/romanization/romanization-display'
import { ChineseRomanizerProvider } from '../domain/romanization/chinese-romanizer'
import { KoreanRomanizerProvider } from '../domain/romanization/korean-romanizer'
import { AzureTransliterationProvider } from '../domain/romanization/azure-transliteration-provider'

const tokens = (source: string) => [{ surface_form: source }]
describe('display-only romanization alignment', () => {
  it('inserts only native aligned boundaries, preserving existing spacing and punctuation', () => {
    expect(formatJapaneseDisplay('青い朝が来る', 'aoiasagakuru', 'aoi asa ga kuru', tokens('青い朝が来る'))).toBe('aoi asa ga kuru')
    expect(formatJapaneseDisplay('青い  朝が来る！', 'aoi  asagakuru!', 'aoi    asa ga kuru !', tokens('青い  朝が来る！'))).toBe('aoi  asa ga kuru!')
    expect(formatJapaneseDisplay('朝朝の光', 'asaasanohikari', 'asa asa no hikari', tokens('朝朝の光'))).toBe('asa asa no hikari')
    expect(displayRomanization('aoi  asa ga kuru!')).toBe('aoi  asa ga kuru!')
  })
  it('does not guess ambiguous Latin boundaries or accept changed readings', () => {
    expect(displayRomanization('ashitamoutao')).toBe('ashitamoutao')
    expect(displayRomanization('ashitamoutao', 'ashita mo utau')).toBe('ashitamoutao')
    expect(formatJapaneseDisplay('歌おう', 'utaō', 'utao u', tokens('歌おう'))).toBeUndefined()
    expect(formatJapaneseDisplay('朝', 'asa', 'a sa extra', tokens('朝'))).toBeUndefined()
  })
  it('rejects missing/malformed alignment, unknown Japanese, names, mixed scripts and decomposed kana', () => {
    for (const value of [undefined, null, {}, [], [null], [{ surface_form: 7 }], [{ surface_form: '夜' }]]) {
      expect(formatJapaneseDisplay('朝', 'asa', 'a sa', value)).toBeUndefined()
    }
    expect(formatJapaneseDisplay('太郎', 'tarō', 'ta rō', [{ surface_form: '太郎', pos_detail_1: '固有名詞' }])).toBeUndefined()
    expect(formatJapaneseDisplay('アオ', 'ao', 'a o', [{ surface_form: 'アオ', verbose: { word_type: 'UNKNOWN' } }])).toBeUndefined()
    for (const source of ['Hello朝123', 'か\u3099くせい']) expect(formatJapaneseDisplay(source, 'raw', 'r aw', tokens(source))).toBeUndefined()
  })
  it('handles empty, whitespace-only and malformed values without changing raw data', () => {
    for (const raw of ['', '  ', '\n \t']) expect(displayRomanization(raw)).toBe(raw)
    for (const raw of [null, undefined, 123, {}, []]) expect(displayRomanization(raw)).toBe('')
    for (const sidecar of [null, {}, 1, 'different', '\nraw']) expect(displayRomanization('raw', sidecar)).toBe('raw')
    expect(formatJapaneseDisplay('', '', '', [])).toBeUndefined()
    expect(formatChineseDisplay(' ', ' ', [])).toBeUndefined()
    for (const parts of [null, {}, [null], [{ origin: '中', result: 7, isZh: true }], [{ origin: '中', result: 'zhōng', isZh: true }]]) {
      expect(formatChineseDisplay('中国', 'zhōng guó', parts)).toBeUndefined()
    }
    expect(formatChineseDisplay('A中', 'A zhōng', [{ origin: 'A', result: 'B', isZh: false }, { origin: '中', result: 'zhōng', isZh: true }])).toBeUndefined()
  })
  it('preserves contextual pinyin, original Latin/number runs, punctuation, names and combining marks', async () => {
    const provider = new ChineseRomanizerProvider()
    const result = await provider.romanize({ text: '重庆银行Hello123，张三的咖啡Cafe\u0301 2026！' })
    expect(result.romanizedText).toBe('chóng qìng yín háng H e l l o 1 2 3 ， zhāng sān de kā fēi C a f e ́   2 0 2 6 ！')
    expect(result.readableText).toBe('chóng qìng yín háng Hello123，zhāng sān de kā fēi Cafe\u0301 2026！')
    const spaced = await provider.romanize({ text: '你 好 A B' })
    expect(spaced.readableText).toBe('nǐ hǎo A B')
    expect(await provider.formatForDisplay({ text: '中国' }, 'zhongguo')).toBeUndefined()
    expect(displayRomanization(result.romanizedText, result.readableText).replaceAll(' ', '')).toBe(result.romanizedText.replaceAll(' ', ''))
  })
  it('retains Korean spacing and leaves Korean/Thai joined output unchanged', async () => {
    const korean = new KoreanRomanizerProvider()
    for (const text of ['푸른 아침이 와요', '푸른아침이와요']) {
      const result = await korean.romanize({ text })
      expect(displayRomanization(result.romanizedText, result.readableText)).toBe(result.romanizedText)
      expect(result.romanizedText.includes(' ')).toBe(text.includes(' '))
    }
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'sawasditonchao' }), { status: 200 }))
    const thai = new AzureTransliterationProvider({ workerUrl: 'https://example.invalid', profile: { language: 'th', fromScript: 'Thai', toScript: 'Latn', displayName: 'Thai' }, fetchFn })
    const result = await thai.romanize({ text: 'สวัสดีตอนเช้า' })
    expect(displayRomanization(result.romanizedText, result.readableText)).toBe('sawasditonchao')
    expect(await prepareReadableText(thai, { text: 'สวัสดีตอนเช้า' }, result.romanizedText)).toBeUndefined()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
  it('prepares legacy cache display locally and tolerates formatting failure without touching raw', async () => {
    const provider = new ChineseRomanizerProvider(), input = { text: '中国Hello123' }
    const raw = 'zhōng guó H e l l o 1 2 3', romanize = vi.spyOn(provider, 'romanize')
    expect(await prepareReadableText(provider, input, raw)).toBe('zhōng guó Hello123')
    expect(romanize).not.toHaveBeenCalled()
    const format = vi.spyOn(provider, 'formatForDisplay').mockRejectedValue(new Error('unavailable'))
    expect(await prepareReadableText(provider, input, raw, 'wrong')).toBeUndefined()
    expect(await prepareReadableText(provider, input, raw, 'zhōng guó Hello123')).toBe('zhōng guó Hello123')
    expect(format).toHaveBeenCalledTimes(1)
  })
})
