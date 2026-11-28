import type { RomanizationInput, RomanizationResult } from './romanization-types'

export interface RomanizerProvider {
  id: string
  displayName: string
  version?: string
  manualSelectable?: boolean
  /** Optional local formatting of an existing raw result; never invoked by display toggles. */
  formatForDisplay?(input: RomanizationInput, raw: string): Promise<string | undefined>
  supports(input: RomanizationInput): boolean
  romanize(input: RomanizationInput): Promise<RomanizationResult>
}
