type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }

/** Mark only local I/O failures, without classifying arbitrary server messages. */
export async function localStorageIO<T>(run: () => Promise<T>): Promise<T> {
    try { return await run() }
    catch (cause) {
      throw Object.assign(new Error(cause instanceof Error ? cause.message : 'Local journal I/O failed', { cause }), { kind: 'storage' })
    }
}
export function createWorshipJournalStorage(storage: Storage): Storage {
  return { getItem: key => localStorageIO(() => storage.getItem(key)), setItem: (key, value) => localStorageIO(() => storage.setItem(key, value)) }
}
