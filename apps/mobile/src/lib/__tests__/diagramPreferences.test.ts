import { describe, expect, it, vi } from 'vitest'
import { createDiagramPreferences, DIAGRAM_PREFERENCES_KEY } from '../diagramPreferences'
import { collectDocumentChords, chordVoicings, orientFretDiagram, keyboardVoicing } from '@lavozmisionera/core/songs/practiceMusic'
import { parseChordProOrLegacy } from '@lavozmisionera/core'

function memory(raw: string | null = null) {
  const data = new Map<string, string>(raw ? [[DIAGRAM_PREFERENCES_KEY, raw]] : [])
  return {
    data,
    async getItem(key: string) { return data.get(key) ?? null },
    async setItem(key: string, value: string) { data.set(key, value) },
    async removeItem(key: string) { data.delete(key) },
  }
}

describe('native diagram preferences and musical inputs', () => {
  it('loads once and restores instrument and handedness on a new store', async () => {
    const storage = memory()
    let reads = 0
    const store = createDiagramPreferences({ ...storage, getItem: async key => { reads++; return storage.getItem(key) } })
    await Promise.all([store.hydrate(), store.hydrate()])
    expect(reads).toBe(1)
    expect(store.getSnapshot().options).toEqual({ instrument: 'guitar', leftHanded: false })
    await Promise.all([store.update({ instrument: 'ukulele' }), store.update({ leftHanded: true })])
    const reloaded = createDiagramPreferences(storage)
    await reloaded.hydrate()
    expect(reloaded.getSnapshot()).toEqual({ options: { instrument: 'ukulele', leftHanded: true }, ready: true, saving: false, error: false })
  })

  it('keeps the old choice until a delayed save commits', async () => {
    let finish!: () => void
    const store = createDiagramPreferences({ ...memory(), setItem: () => new Promise<void>(resolve => { finish = resolve }) })
    await store.hydrate()
    const pending = store.update({ leftHanded: true })
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    expect(store.getSnapshot()).toMatchObject({ options: { leftHanded: false }, saving: true })
    finish()
    await pending
    expect(store.getSnapshot()).toMatchObject({ options: { leftHanded: true }, saving: false })
  })

  it('reports a failed save and supports explicit retry without losing previous options', async () => {
    const storage = memory('{"instrument":"keyboard","leftHanded":true}')
    let fail = true
    const store = createDiagramPreferences({ ...storage, setItem: async (key, value) => {
      if (fail) throw new Error('Disk full')
      await storage.setItem(key, value)
    } })
    await store.hydrate()
    await expect(store.update({ instrument: 'viola' })).rejects.toThrow('Disk full')
    expect(store.getSnapshot()).toMatchObject({ options: { instrument: 'keyboard', leftHanded: true }, error: true })
    fail = false
    await store.update({ instrument: 'viola' })
    expect(store.getSnapshot()).toMatchObject({ options: { instrument: 'viola', leftHanded: true }, error: false })
  })

  it.each(['null', '[]', '{', '{"instrument":"__proto__"}', '{"leftHanded":"yes"}'])('reports invalid stored preferences %s', async raw => {
    const store = createDiagramPreferences(memory(raw))
    await store.hydrate()
    expect(store.getSnapshot()).toMatchObject({ options: { instrument: 'guitar', leftHanded: false }, ready: true, error: true })
    await store.update({ leftHanded: true })
    expect(store.getSnapshot()).toMatchObject({ options: { leftHanded: true }, error: false })
  })

  it('notifies subscribers, handles unreadable storage and rejects writes before hydration', async () => {
    const store = createDiagramPreferences({ ...memory(), getItem: async () => { throw new Error('Unavailable') } })
    await expect(store.update({ leftHanded: true })).rejects.toThrow('not loaded')
    let calls = 0
    const unsubscribe = store.subscribe(() => { calls++ })
    await store.hydrate()
    expect(store.getSnapshot().error).toBe(true)
    expect(calls).toBe(1)
    unsubscribe()
    await store.update({ leftHanded: true })
    expect(calls).toBe(1)
  })

  it('collects positioned and instrumental chords in occurrence key without mutating the document', () => {
    const doc = parseChordProOrLegacy('{title: QA}\n{key: C}\n[C6/9/E]Texto [F]original\n{instrumental: C6/9/E G7}')
    const original = structuredClone(doc)
    const symbols = collectDocumentChords(doc, 2, false)
    expect(symbols).toEqual(['D6/9/F#', 'G', 'A7'])
    const position = chordVoicings(symbols[0])[0]
    expect(position).toBeDefined()
    expect(orientFretDiagram(position, true).notes).toEqual(position.notes)
    expect(Math.min(...position.notes) % 12).toBe(6)
    expect(Math.min(...keyboardVoicing(symbols[0])) % 12).toBe(6)
    expect(doc).toEqual(original)
    expect(collectDocumentChords(doc, 0, false)).toEqual(['C6/9/E', 'F', 'G7'])
  })

  it('includes section-level instrumentals and keeps first-occurrence ordering', () => {
    const doc = { meta: {}, sections: [{ kind: 'verse', instrumental: { chords: ['F', 'C/E'] }, lines: [
      { lyrics: 'Texto', chords: [{ sym: 'C/E', index: 0 }, { sym: 'Bb', index: 2 }] },
    ] }] }
    expect(collectDocumentChords(doc, 2, true)).toEqual(['G', 'D/Gb', 'C'])
    expect(collectDocumentChords({ meta: {}, sections: [] })).toEqual([])
  })
})
