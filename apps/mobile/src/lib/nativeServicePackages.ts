import {
  createServicePackages,
  packageKey,
  verifyManifest,
  type Hash,
  type Manifest,
  type PackageScope,
} from '@lavozmisionera/core/setlists/servicePackages'
import { createNativePackageAccess, localPackageState, revalidationRequired } from './nativePackageAccess'

export type LocalPackageEntry = { scope: PackageScope; state: ReturnType<typeof localPackageState>; recordBytes: number }

export type PackageStorage = {
  read(key: string): Promise<string | null>
  update(
    key: string,
    change: (raw: string | null) => string | null,
  ): Promise<void>
  keys(): Promise<string[]>
}

/** Device-only facade; the existing transport supplies SecureStore credentials. */
export function createNativeServicePackages(options: {
  storage: PackageStorage
  hash: Hash
  currentUserId(): string | null
  request(path: string, init: RequestInit): Promise<Response>
  uuid(): string
}) {
  const access = createNativePackageAccess(options.storage)
  const core = createServicePackages(access.coreStorage, options.hash)
  const controllers = new Map<AbortController, string>()
  const denied = new Set<string>()
  const denialRevisions = new Map<string, number>()
  const unavailable = new Set<string>()
  let generation = 0
  function invalidate() {
    ++generation
    for (const controller of controllers.keys()) controller.abort()
  }
  function active(scope: PackageScope, expected = generation) {
    packageKey(scope)
    if (expected !== generation || options.currentUserId() !== scope.userId)
      throw Object.assign(new Error('Package account changed'), {
        name: 'AbortError',
      })
  }
  async function restoreAfterFailure(scope: PackageScope, expected: number, attempt: Awaited<ReturnType<typeof access.begin>> | undefined, error: unknown) {
    if ([401, 403, 404].includes((error as { status?: number }).status || 0)) return error
    if (expected !== generation || options.currentUserId() !== scope.userId) return error
    if (!attempt) {
      unavailable.add(packageKey(scope))
      return Object.assign(new Error('Could not persist package access check'), { status: 503, requiresRevalidation: true })
    }
    try { await access.finish(attempt, false, () => active(scope, expected)) } catch {
      unavailable.add(packageKey(scope))
      return revalidationRequired()
    }
    return error
  }
  async function request(
    scope: PackageScope,
    signal: AbortSignal,
    resource?: string,
  ) {
    active(scope)
    const path = `/api/churches/${scope.churchId}/annexes/${scope.annexId}/services/${encodeURIComponent(scope.serviceId)}/offline${resource ? `/${resource}` : ''}`
    const response = await options.request(path, {
      method: 'GET',
      cache: 'no-store',
      signal,
      headers: { 'X-LVM-Account': scope.userId },
    })
    if (!response.ok)
      throw Object.assign(new Error('Package request failed'), {
        status: response.status,
      })
    return response.json()
  }
  async function authorizedFailure(
    scope: PackageScope,
    error: unknown,
  ): Promise<never> {
    const status = (error as { status?: number }).status
    if ([401, 403, 404].includes(status || 0)) {
      const key = packageKey(scope)
      denied.add(key)
      denialRevisions.set(key, (denialRevisions.get(key) || 0) + 1)
      try { await core.remove(scope) } catch {
        throw Object.assign(new Error('Package access denied; local cleanup failed'), { status, cleanupFailed: true })
      }
    }
    throw error
  }
  async function readable(scope: PackageScope, expected: number, revision: number) {
    active(scope, expected)
    const key = packageKey(scope)
    if (denied.has(key)) throw Object.assign(new Error('Package access denied'), { status: 403 })
    if (revision !== (denialRevisions.get(key) || 0)) throw Object.assign(new Error('Package removed while reading'), { name: 'AbortError' })
    if (unavailable.has(key)) throw revalidationRequired()
    const pending = await access.pending(key)
    active(scope, expected)
    if (denied.has(key)) throw Object.assign(new Error('Package access denied'), { status: 403 })
    if (revision !== (denialRevisions.get(key) || 0)) throw Object.assign(new Error('Package removed while reading'), { name: 'AbortError' })
    if (pending || unavailable.has(key)) throw revalidationRequired()
  }
  async function read(scope: PackageScope) {
    const expected = generation
    const revision = denialRevisions.get(packageKey(scope)) || 0
    await readable(scope, expected, revision)
    const result = await core.read(scope)
    await readable(scope, expected, revision)
    return result
  }
  return {
    invalidate,
    read,
    async localEntries(): Promise<LocalPackageEntry[]> {
      const owner = options.currentUserId(), expected = generation
      if (!owner) return []
      const result: LocalPackageEntry[] = []
      for (const key of await options.storage.keys()) {
        const [userId, churchId, annexId, serviceId] = JSON.parse(key)
        if (userId !== owner) continue
        const scope = { userId, churchId, annexId, serviceId }
        active(scope, expected)
        const revision = denialRevisions.get(key) || 0
        const raw = await options.storage.read(key)
        active(scope, expected)
        if (raw === null || revision !== (denialRevisions.get(key) || 0)) continue
        // File-store v1 serializes exactly this envelope; superseded/partial files are excluded.
        const recordBytes = new TextEncoder().encode(JSON.stringify({ version: 1, key, raw })).length
        result.push({ scope, state: denied.has(key) || unavailable.has(key) ? 'revalidation' : localPackageState(raw), recordBytes })
      }
      return result
    },
    async list(onRevalidationRequired?: () => void) {
      const owner = options.currentUserId(),
        expected = generation
      if (!owner) return []
      const result = []
      for (const key of await options.storage.keys()) {
        const [userId, churchId, annexId, serviceId] = JSON.parse(key)
        if (userId !== owner) continue
        const scope = { userId, churchId, annexId, serviceId }
        active(scope, expected)
        try {
          const content = await read(scope)
          active(scope, expected)
          if (content) result.push(content)
        } catch (error) {
          active(scope, expected)
          if ([403, 428].includes((error as { status?: number }).status || 0)) onRevalidationRequired?.()
          else throw error
        }
      }
      return result
    },
    async checkAccess(scope: PackageScope, signal: AbortSignal) {
      const expected = generation
      const revision = denialRevisions.get(packageKey(scope)) || 0
      let attempt: Awaited<ReturnType<typeof access.begin>> | undefined
      try {
        active(scope, expected)
        attempt = await access.begin(packageKey(scope), options.uuid(), () => active(scope, expected))
        const manifest: Manifest = await request(scope, signal)
        active(scope, expected)
        await verifyManifest(manifest, scope, options.hash)
        active(scope, expected)
        if (revision !== (denialRevisions.get(packageKey(scope)) || 0)) throw denied.has(packageKey(scope)) ? Object.assign(new Error('Package access changed'), { status: 403 }) : Object.assign(new Error('Package removed during validation'), { name: 'AbortError' })
        await access.finish(attempt, true, () => active(scope, expected))
        denied.delete(packageKey(scope))
        unavailable.delete(packageKey(scope))
        return manifest
      } catch (error) {
        return authorizedFailure(scope, await restoreAfterFailure(scope, expected, attempt, error))
      }
    },
    async prepare(
      scope: PackageScope,
      signal: AbortSignal,
      onProgress?: (done: number, total: number) => void,
    ) {
      const expected = generation,
        controller = new AbortController()
      const revision = denialRevisions.get(packageKey(scope)) || 0
      let attempt: Awaited<ReturnType<typeof access.begin>> | undefined
      const cancel = () => controller.abort()
      signal.addEventListener('abort', cancel, { once: true })
      if (signal.aborted) cancel()
      controllers.set(controller, packageKey(scope))
      try {
        active(scope, expected)
        attempt = await access.begin(packageKey(scope), options.uuid(), () => active(scope, expected))
        const result = await core.prepare(scope, {
          generation: options.uuid(),
          signal: controller.signal,
          isCurrent: () =>
            expected === generation && options.currentUserId() === scope.userId && revision === (denialRevisions.get(packageKey(scope)) || 0),
          manifest: () => request(scope, controller.signal),
          resource: (hash) => request(scope, controller.signal, hash),
          onProgress,
          // Native routes are part of the installed bundle, not an HTTP shell cache.
          prepareShell: async () => {
            active(scope, expected)
          },
        })
        active(scope, expected)
        if (revision !== (denialRevisions.get(packageKey(scope)) || 0)) throw denied.has(packageKey(scope)) ? Object.assign(new Error('Package access changed'), { status: 403 }) : Object.assign(new Error('Package removed during preparation'), { name: 'AbortError' })
        await access.finish(attempt, true, () => active(scope, expected))
        denied.delete(packageKey(scope))
        unavailable.delete(packageKey(scope))
        return result
      } catch (error) {
        return authorizedFailure(scope, await restoreAfterFailure(scope, expected, attempt, error))
      } finally {
        controllers.delete(controller)
        signal.removeEventListener('abort', cancel)
      }
    },
    async remove(scope: PackageScope) {
      active(scope)
      const key = packageKey(scope)
      denialRevisions.set(key, (denialRevisions.get(key) || 0) + 1)
      for (const [controller, pendingKey] of controllers) if (pendingKey === key) controller.abort()
      await options.storage.update(key, () => { active(scope); return null })
      active(scope)
      denied.delete(key)
      unavailable.delete(key)
    },
    async clearAccount(ownerId: string) {
      invalidate()
      for (const key of await options.storage.keys())
        if (JSON.parse(key)[0] === ownerId)
          await options.storage.update(key, () => null)
    },
  }
}
