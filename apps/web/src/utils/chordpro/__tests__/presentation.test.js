import { describe, expect, it } from 'vitest'
import { chordToDegrees, simplifyChord } from '@lavozmisionera/core/chordpro/presentation'
import { formatChord } from '../solfege'
import { transposeSymPrefer } from '..'
import { transposeInstrumental } from '../../songs/instrumental'
import { parseChordProOrLegacy } from '@lavozmisionera/core'

describe('display-only musical notation', () => {
  it.each([
    ['G/B', 'G', '1/3'], ['D/F#', 'G', '5/7'],
    ['F#m7', 'E', '2m7'], ['Bb/D', 'F', '4/6'],
    ['Ab', 'C', 'b6'], ['G#', 'C', '#5'],
    ['B#', 'C#', '7'], ['E#/G##', 'C#', '3/#5'],
    ['Am', 'Am', '1m'], ['C/E', 'Am', '3/5'],
    ['G#dim', 'Am', '#7dim'], ['F#', 'Am', '#6'],
    ['Cm/Eb', 'Cm', '1m/3'], ['Bbb', 'Ab', 'b2'],
  ])('renders %s relative to %s as %s', (chord, key, expected) => {
    expect(chordToDegrees(chord, key)).toBe(expected)
  })

  it.each([
    ['A Dios cantamos', 'C'], ['C/E/G', 'C'], ['N.C.', 'D'],
    ['C(no3)', 'C'], ['C7', 'unknown'], ['C', ''],
  ])('preserves unsupported input %s', (symbol, key) => {
    expect(chordToDegrees(symbol, key)).toBe(symbol)
  })

  it.each([
    ['Cmaj9/E', 'C/E'], ['F#m11/A', 'F#m/A'], ['Dm7b5', 'Ddim'],
    ['Bø7', 'Bdim'], ['Cdim7', 'Cdim'], ['Caug7', 'Caug'],
    ['D7sus4/A', 'Dsus4/A'], ['Emadd9', 'Emadd9'], ['C5/G', 'C5/G'],
    ['A Dios cantamos', 'A Dios cantamos'], ['C6/9', 'C'],
    ['C7b5', 'C(b5)'], ['C7#5', 'C(#5)'], ['Cm7#5', 'Cm(#5)'],
  ])('simplifies %s without losing triad quality/bass', (chord, expected) => {
    expect(simplifyChord(chord)).toBe(expected)
  })

  it('requires explicit choices to remove sus and add', () => {
    expect(simplifyChord('D7sus4/A', { simplifySus: true })).toBe('D/A')
    expect(simplifyChord('Emadd9', { simplifyAdd: true })).toBe('Em')
    expect(simplifyChord('C7sus4add9', { simplifySus: true })).toBe('Cadd9')
    expect(simplifyChord('Cmaj7add#11/E')).toBe('Cadd#11/E')
    expect(simplifyChord('C7add9add13')).toBe('Cadd9add13')
    expect(simplifyChord('C7addb5')).toBe('Caddb5')
    expect(simplifyChord('Cmaj7add#11/E', { simplifyAdd: true })).toBe('C/E')
  })

  it('transposes root/bass before relative formatting and leaves input immutable', () => {
    const original = { chords: ['D/F#', 'Em7', 'Cadd9'], repeat: 2 }
    const shiftedKey = transposeSymPrefer('G', 2)
    expect(transposeInstrumental(original, 2, false, { style: 'numbers', key: shiftedKey, simplify: true }))
      .toEqual({ chords: ['5/7', '6m', '4add9'], repeat: 2 })
    expect(original.chords).toEqual(['D/F#', 'Em7', 'Cadd9'])
    expect(formatChord('Gmaj7/B', { style: 'solfege', simplify: true })).toBe('Sol/Si')
  })

  it('keeps 6/9 extensions and the final bass through transposition, solfege and degrees', () => {
    expect(parseChordProOrLegacy('[C6/9/E]Letra original').sections[0].lines[0].chords[0].sym).toBe('C6/9/E')
    expect(transposeSymPrefer('C6/9/E', 2)).toBe('D6/9/F#')
    expect(formatChord('C6/9/E', { style: 'solfege' })).toBe('Do6/9/Mi')
    expect(chordToDegrees('C6/9/E', 'C')).toBe('1(6/9)/3')
    expect(simplifyChord('C6/9/E')).toBe('C/E')
    expect(formatChord(transposeSymPrefer('C6/9/E', 2), { style: 'numbers', key: 'D', simplify: true })).toBe('1/3')
  })

  it('does not rewrite annotations, lyrics or malformed multi-bass symbols', () => {
    for (const value of ['A Dios cantamos', 'C/E/G', 'Amazing', 'N.C.']) {
      expect(transposeSymPrefer(value, 2)).toBe(value)
      expect(formatChord(value, { style: 'solfege' })).toBe(value)
    }
  })
})
