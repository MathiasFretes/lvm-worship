import type { PracticeInstrument } from '@lavozmisionera/core/songs/practiceMusic'
import { PRACTICE_INSTRUMENTS } from '@lavozmisionera/core/songs/practiceMusic'
import type { KVStorage } from './defaults'

export const DIAGRAM_PREFERENCES_KEY = 'lvm.viewer.diagrams.v1'
export type DiagramPreferences = Readonly<{ instrument: PracticeInstrument; leftHanded: boolean }>
const defaults: DiagramPreferences = Object.freeze({ instrument: 'guitar', leftHanded: false })
type Snapshot = { options: DiagramPreferences; ready: boolean; saving: boolean; error: boolean }

export function createDiagramPreferences(storage: KVStorage) {
  let state: Snapshot = { options: defaults, ready: false, saving: false, error: false }
  let loading: Promise<void> | null = null
  let queue = Promise.resolve()
  const listeners = new Set<() => void>()
  const emit = (next: Snapshot) => { state = next; listeners.forEach(listener => listener()) }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    hydrate() {
      if (state.ready) return Promise.resolve()
      loading ??= (async () => {
        try {
          const raw = await storage.getItem(DIAGRAM_PREFERENCES_KEY)
          const value: unknown = raw === null ? defaults : JSON.parse(raw)
          if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid diagram preferences')
          const { instrument = 'guitar', leftHanded = false } = value as Record<string, unknown>
          if (typeof instrument !== 'string' || !Object.hasOwn(PRACTICE_INSTRUMENTS, instrument) || typeof leftHanded !== 'boolean') throw new Error('Invalid diagram preferences')
          emit({ options: Object.freeze({ instrument: instrument as PracticeInstrument, leftHanded }), ready: true, saving: false, error: false })
        } catch {
          emit({ options: defaults, ready: true, saving: false, error: true })
        }
      })()
      return loading
    },
    update(patch: Partial<DiagramPreferences>) {
      const operation = queue.catch(() => undefined).then(async () => {
        if (!state.ready) throw new Error('Diagram preferences not loaded')
        const options = Object.freeze({ ...state.options, ...patch })
        if (!Object.hasOwn(PRACTICE_INSTRUMENTS, options.instrument) || typeof options.leftHanded !== 'boolean') throw new Error('Invalid diagram preferences')
        emit({ ...state, saving: true, error: false })
        try {
          await storage.setItem(DIAGRAM_PREFERENCES_KEY, JSON.stringify(options))
          emit({ options, ready: true, saving: false, error: false })
        } catch (error) {
          emit({ ...state, saving: false, error: true })
          throw error
        }
      })
      queue = operation
      return operation
    },
  }
}
