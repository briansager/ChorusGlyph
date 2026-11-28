export type RomanizationInput = {
  text: string
  language?: string
  words?: string[]
}

export type RomanizedWord = {
  originalText: string
  romanizedText: string
  startTime?: number
  endTime?: number
}

export type RomanizationStatus = 'complete' | 'unavailable' | 'error'

export type RomanizationResult = {
  originalText: string
  romanizedText: string
  /** Optional display-only spacing; romanizedText remains exact provider output. */
  readableText?: string
  providerId: string
  status: RomanizationStatus
  generation?: 'browser' | 'deterministic' | 'external'
  confidence?: number
  words?: RomanizedWord[]
}
