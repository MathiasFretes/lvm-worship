// Offline package is separate from the musical edit journal and Service 0.1.
export type PackageScope = {
  userId: string
  churchId: string
  annexId: string
  serviceId: string
}
export type Resource = {
  id: string
  kind: string
  sha256: string
  bytes: number
}
export type Manifest = {
  version: 1
  scope: PackageScope
  churchName?: string
  annexName?: string
  serviceRevision: number
  assignmentRevision: number
  annexRevision: number
  rights: { kind: string; credit: string }
  service: {
    schemaVersion: string
    id: string
    title: string
    startsAt: string
    setlist: { id: string; name: string }
  }
  resources: Resource[]
  totalBytes: number
  sha256: string
}
export type PackageContent = {
  manifest: Manifest
  resources: Record<string, unknown>
  savedAt: string
}
type Stage = PackageContent & { generation: string }
type State = {
  version: 1
  active: PackageContent | null
  staging: Stage | null
}
export type Hash = (value: unknown) => Promise<string>
export function serviceFromPackage(content: PackageContent) {
  return {
    ...content.manifest.service,
    items: content.manifest.resources
      .filter((resource) => resource.kind !== 'READING')
      .map((resource) => content.resources[resource.sha256]),
  }
}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const hash = /^[a-f0-9]{64}$/
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`,
      )
      .join(',')}}`
  return JSON.stringify(value)
}
export function packageKey(scope: PackageScope): string {
  if (
    !scope ||
    ![scope.userId, scope.churchId, scope.annexId].every(
      (value) => typeof value === 'string',
    ) ||
    !uuid.test(scope.userId) ||
    !uuid.test(scope.churchId) ||
    !uuid.test(scope.annexId) ||
    typeof scope.serviceId !== 'string' ||
    !scope.serviceId.trim() ||
    scope.serviceId.length > 200
  )
    throw new Error('Invalid package scope')
  return JSON.stringify([
    scope.userId,
    scope.churchId,
    scope.annexId,
    scope.serviceId,
  ])
}
export function sameScope(a: PackageScope, b: PackageScope) {
  return packageKey(a) === packageKey(b)
}
export async function verifyManifest(
  value: Manifest,
  scope: PackageScope,
  sha: Hash,
) {
  if (
    !value ||
    value.version !== 1 ||
    !sameScope(value.scope, scope) ||
    !hash.test(value.sha256) ||
    !Array.isArray(value.resources) ||
    value.resources.length < 1 ||
    value.resources.length > 550
  )
    throw new Error('Invalid package manifest')
  if (
    ![
      value.serviceRevision,
      value.assignmentRevision,
      value.annexRevision,
    ].every((n) => Number.isSafeInteger(n) && n > 0) ||
    value.service?.id !== scope.serviceId ||
    value.service.schemaVersion !== '0.1' ||
    typeof value.service.title !== 'string' ||
    !value.service.title.trim() ||
    !Number.isFinite(Date.parse(value.service.startsAt)) ||
    typeof value.service.setlist?.id !== 'string' ||
    typeof value.service.setlist.name !== 'string'
  )
    throw new Error('Invalid package service')
  if (
    !['original', 'authorized', 'public-domain-verified'].includes(
      value.rights?.kind,
    ) ||
    typeof value.rights.credit !== 'string' ||
    !value.rights.credit.trim()
  )
    throw new Error('Missing content authorization')
  if (
    new Set(value.resources.map((r) => r.id)).size !== value.resources.length ||
    value.resources.some(
      (r) =>
        !r ||
        typeof r.id !== 'string' ||
        !r.id ||
        !hash.test(r.sha256) ||
        !Number.isSafeInteger(r.bytes) ||
        r.bytes < 1 ||
        !['SONG', 'SCRIPTURE', 'SERMON', 'ANNOUNCEMENT', 'READING'].includes(
          r.kind,
        ),
    )
  )
    throw new Error('Invalid package resources')
  const total = value.resources.reduce((n, r) => n + r.bytes, 0)
  if (total !== value.totalBytes || total > 16 * 1024 * 1024)
    throw new Error('Package exceeds storage budget')
  const { sha256: _digest, ...payload } = value
  if ((await sha(payload)) !== value.sha256)
    throw new Error('Package manifest integrity failure')
}
async function verifyResource(
  resource: unknown,
  descriptor: Resource,
  sha: Hash,
) {
  if (!resource || typeof resource !== 'object' || Array.isArray(resource))
    throw new Error('Invalid package resource')
  const value = resource as { id?: string; kind?: string }
  if (
    value.id !== descriptor.id ||
    value.kind !==
      (descriptor.kind === 'READING' ? 'SCRIPTURE' : descriptor.kind) ||
    new TextEncoder().encode(canonical(resource)).length !== descriptor.bytes ||
    (await sha(resource)) !== descriptor.sha256
  )
    throw new Error('Package resource integrity failure')
}
export function createServicePackages(
  storage: {
    read: (key: string) => Promise<string | null>
    update: (
      key: string,
      change: (raw: string | null) => string | null,
    ) => Promise<void>
  },
  sha: Hash,
) {
  function decode(raw: string | null): State {
    if (raw === null) return { version: 1, active: null, staging: null }
    if (raw.length > 34 * 1024 * 1024)
      throw new Error('Package storage exceeds budget')
    const state = JSON.parse(raw)
    if (
      !state ||
      state.version !== 1 ||
      !('active' in state) ||
      !('staging' in state)
    )
      throw new Error('Invalid package storage')
    return state
  }
  async function checked(
    content: PackageContent,
    scope: PackageScope,
    complete: boolean,
  ) {
    if (!Number.isFinite(Date.parse(content.savedAt)))
      throw new Error('Invalid package save date')
    await verifyManifest(content.manifest, scope, sha)
    if (
      !content.resources ||
      typeof content.resources !== 'object' ||
      Array.isArray(content.resources) ||
      Object.keys(content.resources).some(
        (id) => !content.manifest.resources.some((r) => r.sha256 === id),
      )
    )
      throw new Error('Invalid package content')
    for (const r of content.manifest.resources) {
      if (content.resources[r.sha256] === undefined) {
        if (complete) throw new Error('Incomplete package')
        continue
      }
      await verifyResource(content.resources[r.sha256], r, sha)
    }
    return content
  }
  return {
    async read(scope: PackageScope) {
      const state = decode(await storage.read(packageKey(scope)))
      return state.active ? checked(state.active, scope, true) : null
    },
    remove(scope: PackageScope) {
      return storage.update(packageKey(scope), () => null)
    },
    async prepare(
      scope: PackageScope,
      deps: {
        manifest: () => Promise<Manifest>
        resource: (hash: string) => Promise<unknown>
        generation: string
        signal: AbortSignal
        isCurrent: () => boolean
        onProgress?: (done: number, total: number) => void
        prepareShell: () => Promise<void>
      },
    ) {
      const key = packageKey(scope)
      const active = () => {
        if (deps.signal.aborted || !deps.isCurrent())
          throw Object.assign(new Error('Preparation cancelled'), {
            name: 'AbortError',
          })
      }
      active()
      const manifest = await deps.manifest()
      active()
      await verifyManifest(manifest, scope, sha)
      let stage: Stage
      const old = decode(await storage.read(key))
      if (old.staging && old.staging.manifest.sha256 === manifest.sha256) {
        await checked(old.staging, scope, false)
        stage = { ...old.staging, generation: deps.generation }
      } else {
        stage = {
          manifest,
          resources: {},
          savedAt: new Date().toISOString(),
          generation: deps.generation,
        }
        if (old.active) {
          await checked(old.active, scope, true)
          for (const descriptor of manifest.resources) {
            if (old.active.resources[descriptor.sha256] !== undefined) {
              await verifyResource(
                old.active.resources[descriptor.sha256],
                descriptor,
                sha,
              )
              stage.resources[descriptor.sha256] =
                old.active.resources[descriptor.sha256]
            }
          }
        }
      }
      active()
      await storage.update(key, (raw) => {
        active()
        return JSON.stringify({ ...decode(raw), staging: stage })
      })
      let done = 0
      for (const descriptor of manifest.resources) {
        active()
        if (stage.resources[descriptor.sha256] === undefined) {
          const resource = await deps.resource(descriptor.sha256)
          active()
          await verifyResource(resource, descriptor, sha)
          stage = {
            ...stage,
            resources: { ...stage.resources, [descriptor.sha256]: resource },
          }
          await storage.update(key, (raw) => {
            active()
            const state = decode(raw)
            if (state.staging?.generation !== deps.generation)
              throw new Error('A newer preparation is active')
            return JSON.stringify({ ...state, staging: stage })
          })
        }
        active()
        deps.onProgress?.(++done, manifest.resources.length)
      }
      await deps.prepareShell()
      active()
      const current = await deps.manifest()
      active()
      await verifyManifest(current, scope, sha)
      if (current.sha256 !== manifest.sha256)
        throw Object.assign(new Error('Service changed during preparation'), {
          status: 409,
        })
      const result: PackageContent = {
        manifest,
        resources: stage.resources,
        savedAt: new Date().toISOString(),
      }
      await storage.update(key, (raw) => {
        active()
        const state = decode(raw)
        if (state.staging?.generation !== deps.generation)
          throw new Error('A newer preparation is active')
        return JSON.stringify({ version: 1, active: result, staging: null })
      })
      return result
    },
  }
}
