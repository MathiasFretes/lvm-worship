const NOTE = '([A-G])([#b]{0,2})'
// 6/9 is an extension; only a final slash followed by a note is a bass.
const CHORD = new RegExp(`^${NOTE}((?:(?:6/9|maj|Maj|min|Min|dim|aug|sus|add|alt|dom|m|M|ø|°|Δ|\\+|-)|[0-9#b(),])*)(?:/${NOTE})?$`)

/** Full-token recognition: unsupported annotations/lyrics must stay untouched. */
export function parseChordSymbol(symbol) {
  return CHORD.exec(String(symbol ?? ''))
}
