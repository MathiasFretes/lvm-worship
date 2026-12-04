import { describe, expect, it } from 'vitest'
import { serviceSongDocument } from '@lavozmisionera/core/songs/serviceSongDocument'
import { collectDocumentChords } from '@lavozmisionera/core/songs/practiceMusic'
import { formatChord } from '@lavozmisionera/core'

const song = {
  songId: 'qa', title: 'Literal QA', key: 'C', arrangement: [2, 2, 1],
  sections: ['Coro', 'Coro repetido', 'Estrofa'].map(label => ({ kind: 'verse', label,
    lines: [{ text: '😀 [C] {texto literal}', chords: [{ symbol: 'C6/9/E', index: 3 }] }],
  })),
}
describe('structured offline Service song reader', () => {
  it('preserves the already expanded section order, literal text and UTF-16 offsets', () => {
    const source = structuredClone(song)
    const doc = serviceSongDocument(song)
    expect(doc.sections.map(section => section.label)).toEqual(['Coro', 'Coro repetido', 'Estrofa'])
    expect(doc.sections[0].lines[0]).toEqual({ lyrics: '😀 [C] {texto literal}', chords: [{ sym: 'C6/9/E', index: 3 }] })
    expect(collectDocumentChords(doc)).toEqual(['C6/9/E'])
    expect(formatChord(doc.sections[0].lines[0].chords[0].sym, { style: 'numbers', key: doc.meta.key })).toBe('1(6/9)/3')
    doc.sections[0].lines[0].chords[0].sym = 'G'
    expect(song).toEqual(source)
  })

  it('keeps independent occurrence keys and does not reparse literal bracket text', () => {
    const inG = { ...song, key: 'G', sections: [{ kind: 'chorus', label: 'Coro', lines: [{ text: '[Am] Literal', chords: [{ symbol: 'G/B', index: 0 }] }] }] }
    const c = serviceSongDocument(song), g = serviceSongDocument(inG)
    expect(c.meta.key).toBe('C')
    expect(g.meta.key).toBe('G')
    expect(collectDocumentChords(g)).toEqual(['G/B'])
    expect(g.sections[0].lines[0].lyrics).toBe('[Am] Literal')
  })

  it.each([-1, 1, 999, 1.5])('rejects invalid or surrogate-splitting chord index %s', index => {
    const invalid = structuredClone(song)
    invalid.sections[0].lines[0].chords[0].index = index
    expect(() => serviceSongDocument(invalid)).toThrow('Invalid Service song snapshot')
  })

  it('accepts a chord-only line and a historical section with no kind', () => {
    expect(serviceSongDocument({ title: 'Instrumental', key: 'D', sections: [{ label: 'Intro', lines: [{ text: '', chords: [{ symbol: 'D', index: 0 }] }] }] }).sections[0])
      .toEqual({ kind: 'verse', label: 'Intro', lines: [{ lyrics: '', chords: [{ sym: 'D', index: 0 }] }] })
  })

  it.each([null, { ...song, sections: [] }, { ...song, sections: 'bad' }, { ...song, title: null }])('rejects malformed snapshots explicitly', value => {
    expect(() => serviceSongDocument(value)).toThrow('Invalid Service song snapshot')
  })
})
