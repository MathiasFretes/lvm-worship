import { useSyncExternalStore } from 'react'
import type { KVStorage } from './defaults'

export type ChordReadingOptions = Readonly<{
  relativeDegrees: boolean
  simplify: boolean
  simplifySus: boolean
  simplifyAdd: boolean
}>
export const DEFAULT_CHORD_READING: ChordReadingOptions = Object.freeze({
  relativeDegrees: false, simplify: false, simplifySus: false, simplifyAdd: false,
})
export const CHORD_READING_KEY = 'lvm.viewer.chord-reading.v1'
type Snapshot = { options: ChordReadingOptions; saving: boolean; error: boolean }
let snapshot: Snapshot = { options: DEFAULT_CHORD_READING, saving: false, error: false }
let storage: KVStorage | null = null
let queue: Promise<void> = Promise.resolve()
const listeners = new Set<() => void>()
function emit(next: Snapshot) {
  snapshot = next
  listeners.forEach(listener => listener())
}
function parse(raw: string | null): ChordReadingOptions {
  if (!raw) return DEFAULT_CHORD_READING
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid chord reading preferences')
  const result = { ...DEFAULT_CHORD_READING }
  for (const key of Object.keys(result) as (keyof ChordReadingOptions)[]) {
    const stored = (value as Record<string, unknown>)[key]
    if (stored !== undefined && typeof stored !== 'boolean') throw new Error('Invalid chord reading preference')
    if (typeof stored === 'boolean') result[key] = stored
  }
  return Object.freeze(result)
}
export async function hydrateChordReading(store: KVStorage) {
  await queue.catch(() => undefined)
  storage = store
  try {
    emit({ options: parse(await store.getItem(CHORD_READING_KEY)), saving: false, error: false })
  } catch {
    emit({ options: DEFAULT_CHORD_READING, saving: false, error: true })
  }
}
export function getChordReadingSnapshot() { return snapshot }
export function useChordReading() {
  return useSyncExternalStore(listener => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, getChordReadingSnapshot, getChordReadingSnapshot)
}
export function setChordReadingOption(key: keyof ChordReadingOptions, value: boolean): Promise<void> {
  const operation = queue.catch(() => undefined).then(async () => {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_CHORD_READING, key) || typeof value !== 'boolean') throw new Error('Invalid preference')
    const options = Object.freeze({ ...snapshot.options, [key]: value })
    emit({ ...snapshot, saving: true, error: false })
    try {
      if (!storage) throw new Error('Reading preferences are not ready')
      await storage.setItem(CHORD_READING_KEY, JSON.stringify(options))
      emit({ options, saving: false, error: false })
    } catch (error) {
      // A failed durable save must not appear as a persisted preference.
      emit({ ...snapshot, saving: false, error: true })
      throw error
    }
  })
  queue = operation
  return operation
}

export function chordDisplayOptions(style: string, key: string | undefined, options: ChordReadingOptions = DEFAULT_CHORD_READING) {
  return { ...options, style: options.relativeDegrees ? 'numbers' : style, key }
}
