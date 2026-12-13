import { parseLrc } from '../../domain/lyrics/lrc-parser'
import type { LyricsDocument } from '../../domain/lyrics/lyrics-types'

// Original demo lyrics written for ChorusGlyph.
export const sampleLrc = `[00:00.00]Morning light fills the room
[00:04.50]Small blue sparks begin to glow
[00:09.00]We follow every gentle beat
[00:13.75]And make the quiet moment sing`

export const sampleLyrics = parseLrc(sampleLrc)

export const sampleLyricsDocument: LyricsDocument = {
  lines: sampleLyrics,
  title: 'A Small Original Demo',
  artist: 'ChorusGlyph Demo',
  sourceId: 'sample',
}

export type QuickSampleTrack = {
  id: string
  languageLabel: string
  providerId: string
  document: LyricsDocument
}

export const quickSampleTracks: QuickSampleTrack[] = [
  {
    id: 'demo-en',
    languageLabel: 'English',
    providerId: 'japanese-kuroshiro',
    document: sampleLyricsDocument,
  },
  {
    id: 'demo-ja',
    languageLabel: 'Japanese',
    providerId: 'japanese-kuroshiro',
    document: {
      sourceId: 'sample',
      title: '青い朝のメロディ',
      artist: 'ChorusGlyph Demo',
      language: 'ja',
      lines: parseLrc(`[00:00.00]青い朝が来る
[00:04.00]窓の向こうに光が差す
[00:08.50]静かなリズムに合わせて
[00:13.00]明日もまた歌おう`),
    },
  },
  {
    id: 'demo-ko',
    languageLabel: 'Korean',
    providerId: 'korean-local',
    document: {
      sourceId: 'sample',
      title: '푸른 아침 노래',
      artist: 'ChorusGlyph Demo',
      language: 'ko',
      lines: parseLrc(`[00:00.00]푸른 아침이 와요
[00:04.00]창문 너머로 빛이 번져요
[00:08.50]부드러운 리듬을 따라
[00:13.00]우리 함께 노래해요`),
    },
  },
  {
    id: 'demo-zh',
    languageLabel: 'Chinese',
    providerId: 'chinese-pinyin-pro',
    document: {
      sourceId: 'sample',
      title: '蓝色的早晨',
      artist: 'ChorusGlyph Demo',
      language: 'zh',
      lines: parseLrc(`[00:00.00]蓝色的早晨来了
[00:04.00]微风轻轻吹过窗台
[00:08.50]跟着温柔的节拍
[00:13.00]把这一刻唱出来`),
    },
  },
]
