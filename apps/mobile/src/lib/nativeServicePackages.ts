import {
  createServicePackages,
  packageKey,
  verifyManifest,
  type Hash,
  type Manifest,
  type PackageScope,
} from '@lavozmisionera/core/setlists/servicePackages'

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
  const core = createServicePackages(options.storage, options.hash)
  const controllers = new Set<AbortController>()
  const denied = new Set<string>()
  const denialRevisions = new Map<string, number>()
  let generation = 0
  function invalidate() {
    ++generation
    for (const controller of controllers) controller.abort()
  }
  function active(scope: PackageScope, expected = generation) {
    packageKey(scope)
    if (expected !== generation || options.currentUserId() !== scope.userId)
      throw Object.assign(new Error('Package account changed'), {
        name: 'AbortError',
      })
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
  return {
    invalidate,
    async read(scope: PackageScope) {
      const expected = generation
      active(scope, expected)
      if (denied.has(packageKey(scope))) throw Object.assign(new Error('Package access denied'), { status: 403 })
      const result = await core.read(scope)
      active(scope, expected)
      if (denied.has(packageKey(scope))) throw Object.assign(new Error('Package access denied'), { status: 403 })
      return result
    },
    async list() {
      const owner = options.currentUserId(),
        expected = generation
      if (!owner) return []
      const result = []
      for (const key of await options.storage.keys()) {
        if (denied.has(key)) continue
        const [userId, churchId, annexId, serviceId] = JSON.parse(key)
        if (userId !== owner) continue
        const scope = { userId, churchId, annexId, serviceId }
        active(scope, expected)
        const content = await core.read(scope)
        active(scope, expected)
        if (content && !denied.has(key)) result.push(content)
      }
      return result
    },
    async checkAccess(scope: PackageScope, signal: AbortSignal) {
      const expected = generation
      const revision = denialRevisions.get(packageKey(scope)) || 0
      try {
        active(scope, expected)
        const manifest: Manifest = await request(scope, signal)
        active(scope, expected)
        await verifyManifest(manifest, scope, options.hash)
        active(scope, expected)
        if (revision !== (denialRevisions.get(packageKey(scope)) || 0)) throw Object.assign(new Error('Package access changed'), { status: 403 })
        denied.delete(packageKey(scope))
        return manifest
      } catch (error) {
        return authorizedFailure(scope, error)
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
      const cancel = () => controller.abort()
      signal.addEventListener('abort', cancel, { once: true })
      if (signal.aborted) cancel()
      controllers.add(controller)
      try {
        active(scope, expected)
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
        if (revision !== (denialRevisions.get(packageKey(scope)) || 0)) throw Object.assign(new Error('Package access changed'), { status: 403 })
        denied.delete(packageKey(scope))
        return result
      } catch (error) {
        return authorizedFailure(scope, error)
      } finally {
        controllers.delete(controller)
        signal.removeEventListener('abort', cancel)
      }
    },
    async remove(scope: PackageScope) {
      active(scope)
      await core.remove(scope)
    },
    async clearAccount(ownerId: string) {
      invalidate()
      for (const key of await options.storage.keys())
        if (JSON.parse(key)[0] === ownerId)
          await options.storage.update(key, () => null)
    },
  }
}
