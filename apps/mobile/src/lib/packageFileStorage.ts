import { packageKey } from '@lavozmisionera/core/setlists/servicePackages'
import type { PackageStorage } from './nativeServicePackages'

export type PackageFiles = {
  list(): Promise<string[]>
  read(name: string): Promise<string>
  /** Write a temporary file, then rename to this previously unused final name. */
  commit(name: string, text: string): Promise<void>
  remove(name: string): Promise<void>
  size(): Promise<number>
}
const MAX_BYTES = 128 * 1024 * 1024
const recordName = /^([a-f0-9]{64})\.([0-9]{12})\.json$/

/** Single app-wide instance serializes file transactions; does not store tokens. */
export function createPackageFileStorage(
  files: PackageFiles,
  keyHash: (key: string) => Promise<string>,
): PackageStorage {
  let pending: Promise<unknown> = Promise.resolve()
  function serial<T>(run: () => Promise<T>): Promise<T> {
    const task = pending.then(run)
    pending = task.catch(() => undefined)
    return task
  }
  function validateKey(key: string) {
    const [userId, churchId, annexId, serviceId] = JSON.parse(key)
    if (packageKey({ userId, churchId, annexId, serviceId }) !== key)
      throw new Error('Invalid package storage key')
  }
  async function records() {
    const latest = new Map<
      string,
      { name: string; revision: number; key: string; raw: string | null }
    >()
    for (const name of await files.list()) {
      const match = recordName.exec(name)
      if (!match) continue // A crash before rename leaves a noncommitted .part file.
      const previous = latest.get(match[1])
      if (!previous || Number(match[2]) > previous.revision)
        latest.set(match[1], {
          name,
          revision: Number(match[2]),
          key: '',
          raw: null,
        })
    }
    for (const [digest, row] of latest) {
      const value = JSON.parse(await files.read(row.name))
      if (
        value.version !== 1 ||
        typeof value.key !== 'string' ||
        !(value.raw === null || typeof value.raw === 'string')
      )
        throw new Error('Invalid package file')
      validateKey(value.key)
      if ((await keyHash(value.key)) !== digest)
        throw new Error('Package file scope mismatch')
      row.key = value.key
      row.raw = value.raw
    }
    return latest
  }
  return {
    read: (key) =>
      serial(async () => {
        validateKey(key)
        return (await records()).get(await keyHash(key))?.raw ?? null
      }),
    keys: () =>
      serial(async () =>
        [...(await records()).values()]
          .filter((row) => row.raw !== null)
          .map((row) => row.key),
      ),
    update: (key, change) =>
      serial(async () => {
        validateKey(key)
        const all = await records(),
          digest = await keyHash(key),
          previous = all.get(digest)
        const raw = change(previous?.raw ?? null)
        if (raw === previous?.raw || (!previous && raw === null)) return
        const owner = JSON.parse(key)[0]
        const owned =
          [...all.values()].filter(
            (row) =>
              row.raw !== null &&
              row.key !== key &&
              JSON.parse(row.key)[0] === owner,
          ).length + (raw === null ? 0 : 1)
        if (owned > 50)
          throw Object.assign(new Error('Package count limit reached'), {
            name: 'StorageError',
          })
        // Reclaim superseded snapshots and uncommitted writes before allocating.
        const live = new Set([...all.values()].map((row) => row.name))
        for (const name of await files.list())
          if (!live.has(name)) await files.remove(name)
        const revision = (previous?.revision ?? 0) + 1
        if (revision > 999999999999)
          throw new Error('Package storage revision exhausted')
        const text = JSON.stringify({ version: 1, key, raw })
        if (
          raw !== null &&
          (await files.size()) + new TextEncoder().encode(text).length >
            MAX_BYTES
        )
          throw Object.assign(new Error('Package storage budget exceeded'), {
            name: 'StorageError',
          })
        const name = `${digest}.${String(revision).padStart(12, '0')}.json`
        await files.commit(name, text)
        // The tombstone remains committed even if the process dies during cleanup.
        if (previous) await files.remove(previous.name)
      }),
  }
}
