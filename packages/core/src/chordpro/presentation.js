// Display-only chord transformations. Never apply these to lyrics or saved charts.
const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const LETTERS = 'CDEFGAB'
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]
import { parseChordSymbol } from './symbol'

function parse(symbol) {
  return parseChordSymbol(symbol)
}
function accidental(value) {
  return [...value].reduce((total, char) => total + (char === '#' ? 1 : -1), 0)
}
function keyParts(key) {
  const result = /^([A-G])([#b]{0,2})(m|min|minor|maj|major)?$/.exec(String(key ?? '').trim())
  return result ? { letter: result[1], acc: result[2], minor: ['m', 'min', 'minor'].includes(result[3]) } : null
}
function degree(letter, acc, key) {
  // Preserve written scale spelling: C# and Db can have different functions.
  const index = (LETTERS.indexOf(letter) - LETTERS.indexOf(key.letter) + 7) % 7
  const expected = (key.minor ? MINOR : MAJOR)[index]
  const actual = PITCH[letter] + accidental(acc) - PITCH[key.letter] - accidental(key.acc)
  const difference = ((actual - expected + 6) % 12 + 12) % 12 - 6
  return `${difference < 0 ? 'b'.repeat(-difference) : '#'.repeat(difference)}${index + 1}`
}

/** Relative to the named major/natural-minor tonic; chord quality stays explicit. */
export function chordToDegrees(symbol, keyName) {
  const chord = parse(symbol), key = keyParts(keyName)
  if (!chord || !key) return symbol
  const [, letter, acc, quality, bass, bassAcc] = chord
  const extension = quality.includes('/') ? `(${quality})` : quality
  return degree(letter, acc, key) + extension + (bass ? '/' + degree(bass, bassAcc, key) : '')
}

/** Keep triad quality and bass. sus/add remain unless explicitly requested. */
export function simplifyChord(symbol, { simplifySus = false, simplifyAdd = false } = {}) {
  const chord = parse(symbol)
  if (!chord) return symbol
  const [, letter, acc, quality, bass, bassAcc] = chord
  let triad = ''
  if (/^(?:m7b5|ø)/.test(quality)) triad = 'dim'
  else if (/^(?:dim|°)/.test(quality)) triad = 'dim'
  else if (/^(?:aug|\+)/.test(quality)) triad = 'aug'
  else if (/^(?:Min|min|m(?!aj)|-)/.test(quality)) triad = 'm'
  else if (/^5$/.test(quality)) triad = '5'
  const triadModifiers = quality.replace(/add[#b]?\d+|sus[24]?/g, '')
  if (triad !== 'dim' && /b5/.test(triadModifiers)) triad += '(b5)'
  if (triad !== 'aug' && /#5/.test(triadModifiers)) triad += '(#5)'
  const sus = quality.match(/sus[24]?/g)
  const add = quality.match(/add[#b]?\d+/g)
  if (sus && !simplifySus) triad += [...new Set(sus)].join('')
  if (add && !simplifyAdd) triad += [...new Set(add)].join('')
  return letter + acc + triad + (bass ? '/' + bass + bassAcc : '')
}
