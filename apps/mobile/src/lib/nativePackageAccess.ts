import type { PackageStorage } from './nativeServicePackages'

type Attempt = { key: string; id: string; previous: string | undefined }
function state(raw: string | null): Record<string, unknown> {
  if (raw === null) return { version: 1, active: null, staging: null }
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object' || Array.isArray(value) || (value as { version?: number }).version !== 1 || !('active' in value) || !('staging' in value)) throw new Error('Invalid native package state')
  return value as Record<string, unknown>
}
function marker(value: Record<string, unknown>): string | undefined {
  const id = value.nativeAccessPending
  if (id !== undefined && (typeof id !== 'string' || !id || id.length > 200)) throw new Error('Invalid native access marker')
  return id as string | undefined
}
export const revalidationRequired = () => Object.assign(new Error('Package needs fresh authorization'), { status: 428, requiresRevalidation: true })
export function localPackageState(raw: string): 'saved' | 'incomplete' | 'revalidation' | 'unreadable' {
  try {
    const value = state(raw)
    if (marker(value) !== undefined) return 'revalidation'
    for (const item of [value.active, value.staging]) if (item !== null && (typeof item !== 'object' || Array.isArray(item))) return 'unreadable'
    return value.active === null ? 'incomplete' : 'saved'
  } catch { return 'unreadable' }
}

/** Write-ahead marker: a failed deletion cannot restore a known-rejected package on restart. */
export function createNativePackageAccess(storage: PackageStorage) {
  return {
    coreStorage: {
      read: (key: string) => storage.read(key),
      update: (key: string, change: (raw: string | null) => string | null) => storage.update(key, raw => {
        const pending = marker(state(raw))
        const next = change(raw)
        if (next === null || pending === undefined) return next
        return JSON.stringify({ ...state(next), nativeAccessPending: pending })
      }),
    },
    async pending(key: string) { return marker(state(await storage.read(key))) !== undefined },
    async begin(key: string, id: string, active: () => void): Promise<Attempt> {
      let previous: string | undefined
      if (!id || id.length > 200) throw new Error('Invalid access operation')
      await storage.update(key, raw => {
        active()
        const value = state(raw)
        previous = marker(value)
        return JSON.stringify({ ...value, nativeAccessPending: id })
      })
      active()
      return { key, id, previous }
    },
    async finish(attempt: Attempt, success: boolean, active: () => void) {
      await storage.update(attempt.key, raw => {
        active()
        if (raw === null) return raw
        const value = state(raw)
        if (marker(value) !== attempt.id) {
          if (success) throw Object.assign(new Error('A newer access check is active'), { status: 409 })
          return raw
        }
        delete value.nativeAccessPending
        if (!success && attempt.previous !== undefined) value.nativeAccessPending = attempt.previous
        return JSON.stringify(value)
      })
      active()
    },
  }
}
