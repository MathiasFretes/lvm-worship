export type FretVoicing = {
  frets: number[]
  fingers: number[]
  notes: number[]
  barres: { fret: number; start: number; end: number }[]
  count: number
  score: number
  position: number
}
export type PracticeInstrument = 'guitar' | 'ukulele' | 'cavaquinho' | 'viola' | 'keyboard'
export const PRACTICE_INSTRUMENTS: Record<PracticeInstrument, number[] | null>
export function notePitch(note: string): number | null
export function pitchName(pitch: number, flats?: boolean): string
export function describeChord(symbol: string): { symbol: string; root: number; bass: number; pitches: number[]; quality: string } | null
export function fingeringForFrets(frets: number[]): Pick<FretVoicing, 'count' | 'fingers' | 'barres'>
export function orientFretDiagram(voicing: FretVoicing, leftHanded?: boolean): FretVoicing
export function chordVoicings(symbol: string, instrument?: PracticeInstrument, limit?: number): FretVoicing[]
export function keyboardVoicing(symbol: string): number[]
export function collectSongChords(blocks: { lines?: { instrumental?: { chords: string[] }; chords?: (string | { sym?: string; chord?: string; symbol?: string })[] }[] }[], transpose: (symbol: string) => string): string[]
export function midiFrequency(note: number): number
export function collectDocumentChords(doc: import('../chordpro/types').SongDoc, steps?: number, preferFlat?: boolean): string[]
