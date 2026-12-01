import { describe, expect, it } from 'vitest'
import { chordVoicings, collectSongChords, describeChord, fingeringForFrets, keyboardVoicing, midiFrequency, notePitch, orientFretDiagram } from '../practiceMusic'

describe('practice instrument harmony', () => {
  it('mirrors strings, fingers and barres without changing sounding notes or source', () => {
    const source = { frets: [1, 3, 3, 2, 1, 1], notes: [41, 48, 53, 57, 60, 65], ...fingeringForFrets([1, 3, 3, 2, 1, 1]) }
    const original = structuredClone(source)
    const left = orientFretDiagram(source, true)
    expect(left.frets).toEqual([1, 1, 2, 3, 3, 1])
    expect(left.fingers).toEqual([...source.fingers].reverse())
    expect(left.barres).toEqual(source.barres.map(barre => ({ ...barre, start: 5 - barre.end, end: 5 - barre.start })))
    expect(left.notes).toEqual(source.notes)
    expect(orientFretDiagram(left, true)).toEqual(source)
    expect(source).toEqual(original)
    left.frets[0] = 9
    left.notes[0] = 0
    left.barres[0].start = 9
    expect(source).toEqual(original)
  })

  it('distinguishes the 6/9 extension from the final bass and rejects unsupported notation', () => {
    expect(describeChord('C6/9/E')).toMatchObject({ root: 0, bass: 4, pitches: [0, 4, 7, 9, 2] })
    expect(Math.min(...keyboardVoicing('C6/9/E')) % 12).toBe(4)
    const positions = chordVoicings('C6/9/E')
    expect(positions.length).toBeGreaterThan(0)
    for (const position of positions) {
      expect(Math.min(...position.notes) % 12).toBe(4)
      expect(new Set(position.notes.map(note => note % 12))).toEqual(new Set([0, 4, 7, 9, 2]))
    }
    expect(chordVoicings('C/E/G')).toEqual([])
    expect(keyboardVoicing('A Dios cantamos')).toEqual([])
  })
  it('preserves extensions and slash bass without inventing an unknown chord', () => {
    expect(describeChord('Bbmaj7/D')).toMatchObject({ root: 10, bass: 2, pitches: [10, 2, 5, 9] })
    expect(describeChord('Cunknown')).toBeNull()
    expect(chordVoicings('Cunknown')).toEqual([])
    expect(notePitch('B#')).toBe(0)
  })

  it.each(['C', 'Am', 'F', 'G7', 'C/E', 'F#m7', 'Bdim', 'E5'])('generates positions with the correct bass and chord notes for %s', symbol => {
    const chord = describeChord(symbol)
    const positions = chordVoicings(symbol)
    expect(positions.length).toBeGreaterThan(0)
    for (const position of positions) {
      expect(Math.min(...position.notes) % 12).toBe(chord.bass)
      expect(position.notes.every(note => chord.pitches.includes(note % 12))).toBe(true)
      expect(chord.pitches.every(pitch => position.notes.some(note => note % 12 === pitch))).toBe(true)
      expect(Number.isFinite(position.position)).toBe(true)
      expect(position.count).toBeLessThanOrEqual(4)
    }
  })

  it('does not barre across strings that must ring open or at lower frets', () => {
    expect(fingeringForFrets([1, 3, 3, 2, 1, 1]).count).toBe(3)
    expect(fingeringForFrets([1, 0, 1, 0, 1, 0]).count).toBe(3)
    expect(fingeringForFrets([3, 1, 3, 1, 3, 1]).count).toBe(4)
  })

  it('supports reentrant ukulele and keyboard inversions', () => {
    expect(chordVoicings('C', 'ukulele').length).toBeGreaterThan(0)
    const notes = keyboardVoicing('C/E')
    expect(Math.min(...notes) % 12).toBe(4)
    expect(new Set(notes.map(note => note % 12))).toEqual(new Set([0, 4, 7]))
    expect(midiFrequency(69)).toBe(440)
  })

  it('collects actual parser chord symbols in first-occurrence order', () => {
    const blocks = [{ lines: [{ chords: [{ sym: 'C' }, { sym: 'G7' }, { sym: 'C' }] }] }]
    expect(collectSongChords(blocks, symbol => symbol)).toEqual(['C', 'G7'])
  })
})
