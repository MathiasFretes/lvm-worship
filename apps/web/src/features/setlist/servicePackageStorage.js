import {
  canonical,
  createServicePackages,
} from '@lavozmisionera/core/setlists/servicePackages'
export async function packageHash(value) {
  const bytes = new TextEncoder().encode(canonical(value))
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}
function open() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error('Offline storage unavailable'))
    const request = indexedDB.open('lvm-service-packages', 1)
    let abandoned = false
    request.onupgradeneeded = () => request.result.createObjectStore('packages')
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      abandoned = true
      reject(new Error('Close other LVM tabs'))
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      if (abandoned) request.result.close()
      else resolve(request.result)
    }
  })
}
async function transact(mode, action) {
  const database = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction('packages', mode),
        store = tx.objectStore('packages')
      let result, failure
      tx.oncomplete = () => resolve(result)
      tx.onabort = () =>
        reject(failure || tx.error || new Error('Offline storage failed'))
      tx.onerror = () => {}
      action(
        store,
        (value) => {
          result = value
        },
        (error) => {
          failure = error
          tx.abort()
        },
      )
    })
  } finally {
    database.close()
  }
}
export const packageStorage = {
  read(key) {
    return transact('readonly', (store, done) => {
      const request = store.get(key)
      request.onsuccess = () => done(request.result ?? null)
    })
  },
  update(key, change) {
    return transact('readwrite', (store, done, fail) => {
      const keys = store.getAllKeys(),
        values = store.getAll()
      values.onsuccess = () => {
        try {
          const index = keys.result.indexOf(key),
            previous = index < 0 ? null : values.result[index],
            next = change(previous)
          const raw = values.result.filter((_, i) => i !== index)
          if (next !== null) raw.push(next)
          const owner = JSON.parse(key)[0],
            owned =
              keys.result.filter((k) => JSON.parse(k)[0] === owner && k !== key)
                .length + (next === null ? 0 : 1)
          if (
            next !== null &&
            (owned > 50 ||
              raw.reduce(
                (n, value) => n + new TextEncoder().encode(value).length,
                0,
              ) >
                128 * 1024 * 1024)
          )
            throw Object.assign(
              new Error('Offline package storage limit reached'),
              { name: 'StorageError' },
            )
          if (next === null) store.delete(key)
          else store.put(next, key)
          done()
        } catch (error) {
          fail(error)
        }
      }
    })
  },
}
export const servicePackages = createServicePackages(
  packageStorage,
  packageHash,
)
export async function listServicePackages(ownerId) {
  const rows = await transact('readonly', (store, done) => {
    const keys = store.getAllKeys(),
      values = store.getAll()
    values.onsuccess = () =>
      done(keys.result.map((key, i) => ({ key, raw: values.result[i] })))
  })
  const result = []
  for (const row of rows) {
    const ids = JSON.parse(row.key)
    if (ids[0] !== ownerId) continue
    const scope = {
      userId: ids[0],
      churchId: ids[1],
      annexId: ids[2],
      serviceId: ids[3],
    }
    const content = await servicePackages.read(scope)
    if (content) result.push(content)
  }
  return result
}
const cleanups = new Map()
export function waitForPackageCleanup(ownerId) {
  return cleanups.get(ownerId) || Promise.resolve()
}
export function removeServicePackagesForAccount(ownerId) {
  const operation = transact('readwrite', (store, done, fail) => {
    const request = store.getAllKeys()
    request.onsuccess = () => {
      try {
        for (const key of request.result)
          if (JSON.parse(key)[0] === ownerId) store.delete(key)
        done()
      } catch (error) {
        fail(error)
      }
    }
  })
  cleanups.set(ownerId, operation)
  const settled = () => {
    if (cleanups.get(ownerId) === operation) cleanups.delete(ownerId)
  }
  operation.then(settled, settled)
  return operation
}
