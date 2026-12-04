import { parseChordSymbol } from './symbol'

export function parseChordPro(text){
  const lines = text.replace(/\r\n/g,'\n').split('\n'); const meta={}; const blocks=[]; let current={section:'',lines:[]}
  const metaRe=/^\{\s*([^:}]+)\s*:\s*([^}]*)\s*\}\s*$/
  for(const raw of lines){
    if (/^\s*#/.test(raw)) { continue } // ignore ChordPro comment lines starting with '#'
    const m=raw.match(metaRe); if(m){ meta[m[1].trim().toLowerCase()] = m[2].trim(); continue }
    if(raw.trim()===''){ if(current.lines.length) blocks.push(current); current={section:'',lines:[]}; continue }
    const secMatch=raw.match(/^\s*(?:##?\s*|\[)([^#\]]+?)(?:\])?\s*$/);
    if(secMatch){
      const tag=secMatch[1].trim();
      const bracketOnly=/^\s*\[[^\]]+\]\s*$/.test(raw);
      const chordLike=/^[A-G][#b]?(?:m|maj|min|dim|aug|sus|add)?\d*(?:\/[A-G][#b]?)?$/i.test(tag);
        if(!raw.includes('[') || (bracketOnly && !chordLike)){
          // Treat lines like [VERSE] as section headers rather than chords
          if(current.lines.length) blocks.push(current); current={section:tag,lines:[]}; continue
        }
    }
    const { plain, chords } = extractChords(raw); current.lines.push({ text: plain, chords })
  } if(current.lines.length) blocks.push(current); return { meta, blocks }
}
export function extractChords(line){
  const chords=[]
  let plain=''
  let cursor=0
  while(cursor < line.length){
    const open=line.indexOf('[', cursor)
    const close=open < 0 ? -1 : line.indexOf(']', open + 1)
    if(open < 0 || close < 0){ plain += line.slice(cursor); break }
    plain += line.slice(cursor, open)
    chords.push({ sym: line.slice(open + 1, close).trim(), index: plain.length })
    cursor=close + 1
  }
  return { plain, chords }
}
export function makeMonospaceChordLine(_plain, chordPositions){
  if(!chordPositions?.length) return ''
  const parts=[]
  let cursor=0
  for(const chord of chordPositions){
    parts.push(' '.repeat(Math.max(0, chord.index - cursor)), chord.sym)
    cursor=chord.index + chord.sym.length
  }
  return parts.join('')
}
export const KEYS=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']; const FLAT={'Db':'C#','Eb':'D#','Gb':'F#','Ab':'G#','Bb':'A#'}; function norm(n){ return FLAT[n] || n }
// Normalize a key name to its sharp spelling in KEYS ('Bb' -> 'A#'); unknown
// input passes through. Shared so key comparisons agree across modules.
export function normKey(k){ return norm(k) }

// Extract normalized root (sharp-preference) from a key/chord string.
// Examples: 'Em' -> 'E', 'C#m' -> 'C#', 'Bb' -> 'A#'
export function keyRoot(key){
  if (!key) return ''
  const m = String(key).match(/^\s*([A-G][#b]?)/)
  if (!m) return ''
  return norm(m[1])
}

export function stepsBetween(fromKey, toKey){
  if(!fromKey||!toKey) return 0
  const aRoot = keyRoot(fromKey)
  const bRoot = keyRoot(toKey)
  const a=KEYS.indexOf(aRoot); const b=KEYS.indexOf(bRoot)
  if(a===-1||b===-1) return 0
  return (b-a+12)%12
}

export function transposeSym(sym, steps, preferFlat = false){
  // Legacy/simple behavior with a default preference; does not preserve original accidental.
  if (steps === 0) return sym
  const chord = parseChordSymbol(sym); if (!chord) return sym
  const [, letter, acc, quality, bass, bassAcc] = chord
  const root = transposeNote(letter + acc, steps, preferFlat)
  const low = bass ? transposeNote(bass + bassAcc, steps, preferFlat) : null
  if (!root || (bass && !low)) return sym
  return root + quality + (bass ? '/' + low : '')
}

function transposeNote(note, steps, preferFlat) {
  const index = KEYS.indexOf(norm(note)); if (index < 0) return null
  const shifted = KEYS[((index + steps) % 12 + 12) % 12]
  return preferFlat && SHARP_TO_FLAT[shifted] ? SHARP_TO_FLAT[shifted] : shifted
}

// Preserve original accidental choice: flats stay flats, sharps stay sharps.
export function transposeSymPrefer(sym, steps, defaultPreferFlat = false){
  if (steps === 0) return sym
  const chord = parseChordSymbol(sym); if (!chord) return sym
  const [, base, acc, quality, bass, bassAcc] = chord
  const prefer = accidental => accidental.includes('b') ? true : accidental.includes('#') ? false : defaultPreferFlat
  const root = transposeNote(base + acc, steps, prefer(acc))
  const low = bass ? transposeNote(bass + bassAcc, steps, prefer(bassAcc)) : null
  if (!root || (bass && !low)) return sym
  return root + quality + (bass ? '/' + low : '')
}

// Map sharp roots to their flat enharmonics for display
const SHARP_TO_FLAT = { 'C#':'Db', 'D#':'Eb', 'F#':'Gb', 'G#':'Ab', 'A#':'Bb' }

// Format a key (root + suffix like 'm') to preferred accidental style.
// pref: 'sharp' | 'flat'
export function formatKey(key, pref = 'sharp'){
  const s = String(key || '')
  const m = s.match(/^([A-G][#b]?)(.*)$/)
  if (!m) return s
  const root = norm(m[1])
  const rest = m[2] || ''
  if (pref === 'flat' && SHARP_TO_FLAT[root]) return SHARP_TO_FLAT[root] + rest
  return root + rest
}
