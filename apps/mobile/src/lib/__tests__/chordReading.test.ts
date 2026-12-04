import { beforeEach, describe, expect, it } from 'vitest'
import { formatChord, transposeInstrumental, transposeSymPrefer } from '@lavozmisionera/core'
import {
  CHORD_READING_KEY, DEFAULT_CHORD_READING, chordDisplayOptions,
  getChordReadingSnapshot, hydrateChordReading, setChordReadingOption,
} from '../chordReading'
import { columnMeasureKey } from '../columnLayout'

function memory(raw: string | null = null) {
  const data = new Map<string, string>(raw ? [[CHORD_READING_KEY, raw]] : [])
  return {
    data,
    async getItem(key: string) { return data.get(key) ?? null },
    async setItem(key: string, value: string) { data.set(key, value) },
    async removeItem(key: string) { data.delete(key) },
  }
}
describe('native chord reading preferences', () => {
  it('keeps the final bass and 6/9 extension in the shared native display pipeline', () => {
    const transposed = transposeSymPrefer('C6/9/E', 2)
    expect(transposed).toBe('D6/9/F#')
    expect(formatChord(transposed, chordDisplayOptions('letters', 'D', { ...DEFAULT_CHORD_READING, relativeDegrees: true }))).toBe('1(6/9)/3')
    expect(formatChord(transposed, chordDisplayOptions('solfege', 'D'))).toBe('Re6/9/Fa#')
    expect(formatChord('A Dios cantamos', chordDisplayOptions('solfege', 'D'))).toBe('A Dios cantamos')
  })
  beforeEach(async () => { await hydrateChordReading(memory()) })

  it('starts with the original chart and no simplification', () => {
    expect(getChordReadingSnapshot()).toEqual({ options: DEFAULT_CHORD_READING, saving: false, error: false })
    expect(chordDisplayOptions('solfege', 'G').style).toBe('solfege')
  })

  it('retains all presentation choices through a restart', async () => {
    const store = memory()
    await hydrateChordReading(store)
    await setChordReadingOption('relativeDegrees', true)
    await setChordReadingOption('simplify', true)
    await setChordReadingOption('simplifySus', true)
    await setChordReadingOption('simplifyAdd', true)
    await hydrateChordReading(memory())
    expect(getChordReadingSnapshot().options).toEqual(DEFAULT_CHORD_READING)
    await hydrateChordReading(store)
    expect(Object.values(getChordReadingSnapshot().options)).toEqual([true, true, true, true])
  })

  it('serializes concurrent changes without dropping either choice', async () => {
    await Promise.all([setChordReadingOption('relativeDegrees', true), setChordReadingOption('simplify', true)])
    expect(getChordReadingSnapshot().options).toMatchObject({ relativeDegrees: true, simplify: true })
  })

  it('only adopts an option after the durable write finishes', async () => {
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const store = memory()
    await hydrateChordReading({ ...store, setItem: async (key, value) => { await gate; await store.setItem(key, value) } })
    const saved = setChordReadingOption('relativeDegrees', true)
    await Promise.resolve()
    await Promise.resolve()
    expect(getChordReadingSnapshot().options.relativeDegrees).toBe(false)
    expect(getChordReadingSnapshot().saving).toBe(true)
    release()
    await saved
    expect(getChordReadingSnapshot().options.relativeDegrees).toBe(true)
  })

  it('keeps the previous preference on failure, reports it and allows retry', async () => {
    const store = memory()
    let fail = true
    await hydrateChordReading({ ...store, setItem: async (key, value) => {
      if (fail) throw new Error('Disk full')
      await store.setItem(key, value)
    } })
    await expect(setChordReadingOption('simplify', true)).rejects.toThrow('Disk full')
    expect(getChordReadingSnapshot()).toEqual({ options: DEFAULT_CHORD_READING, saving: false, error: true })
    fail = false
    await setChordReadingOption('simplify', true)
    expect(getChordReadingSnapshot()).toMatchObject({ options: { simplify: true }, error: false })
  })

  it.each(['{', '[]', '{"simplify":"true"}', 'null'])('reports malformed persisted data %s', async raw => {
    await hydrateChordReading(memory(raw))
    expect(getChordReadingSnapshot()).toEqual({ options: DEFAULT_CHORD_READING, saving: false, error: true })
  })

  it('recovers from an unreadable store without holding the launch gate', async () => {
    await hydrateChordReading({ ...memory(), getItem: async () => { throw new Error('Unavailable') } })
    expect(getChordReadingSnapshot().error).toBe(true)
  })

  it('uses the selected occurrence key for degrees, preserving the arrangement', () => {
    const original = { chords: ['D/F#', 'Em7', 'Cadd9'] }
    const options = { ...DEFAULT_CHORD_READING, relativeDegrees: true, simplify: true }
    const inA = chordDisplayOptions('letters', 'A', options)
    expect(transposeInstrumental(original, 2, false, inA).chords).toEqual(['5/7', '6m', '4add9'])
    expect(formatChord('Gmaj7/B', chordDisplayOptions('solfege', 'G', options))).toBe('1/3')
    expect(formatChord('C/E', chordDisplayOptions('letters', 'Am', options))).toBe('3/5')
    expect(original.chords).toEqual(['D/F#', 'Em7', 'Cadd9'])
  })

  it('invalidates column measurements for each presentation input and key', () => {
    const base = { width: 700, steps: 0, preferFlat: false, chordStyle: 'letters', showChords: true, showSections: true, displayKey: 'G', readingOptions: DEFAULT_CHORD_READING }
    const variants = [
      { ...base, displayKey: 'Em' },
      ...Object.keys(DEFAULT_CHORD_READING).map(key => ({ ...base, readingOptions: { ...DEFAULT_CHORD_READING, [key]: true } })),
    ]
    expect(new Set([base, ...variants].map(columnMeasureKey)).size).toBe(6)
    expect(columnMeasureKey(base)).toBe(columnMeasureKey({ ...base, readingOptions: { ...DEFAULT_CHORD_READING } }))
  })
})
