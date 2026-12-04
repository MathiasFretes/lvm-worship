import type { SongDoc } from '../chordpro/types'

/** Service already expands its section order. Preserve literal lyrics and UTF-16 offsets. */
export function serviceSongDocument(input: unknown): SongDoc {
  const invalid = (): never => { throw new Error('Invalid Service song snapshot') }
  const object = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid()
    return value as Record<string, unknown>
  }
  const text = (value: unknown, max: number): string => {
    if (typeof value !== 'string' || value.length > max) return invalid()
    return value
  }
  const song = object(input)
  const title = text(song.title, 300), key = text(song.key, 80)
  if (!Array.isArray(song.sections) || !song.sections.length || song.sections.length > 200) return invalid()
  return { meta: { title, key }, sections: song.sections.map(raw => {
    const section = object(raw)
    const label = text(section.label, 160)
    const kind = section.kind === undefined ? 'verse' : text(section.kind, 80)
    if (!Array.isArray(section.lines) || section.lines.length > 1000) return invalid()
    return { kind, label, lines: section.lines.map(rawLine => {
      const line = object(rawLine)
      const lyrics = text(line.text, 10000)
      if (!Array.isArray(line.chords) || line.chords.length > 200) return invalid()
      return { lyrics, chords: line.chords.map(rawChord => {
        const chord = object(rawChord)
        const sym = text(chord.symbol, 80), index = chord.index
        if (!sym || !Number.isSafeInteger(index) || (index as number) < 0 || (index as number) > lyrics.length) return invalid()
        const offset = index as number
        if (offset > 0 && offset < lyrics.length && /[\uD800-\uDBFF]/.test(lyrics[offset - 1]) && /[\uDC00-\uDFFF]/.test(lyrics[offset])) return invalid()
        return { sym, index: offset }
      }) }
    }) }
  }) }
}
