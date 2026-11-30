import { describe, it, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import {
  canonical,
  createServicePackages,
  packageKey,
  type PackageScope,
  type Manifest,
} from '@lavozmisionera/core/setlists/servicePackages'
const scope: PackageScope = {
  userId: '00000000-0000-4000-8000-000000000001',
  churchId: '00000000-0000-4000-8000-000000000011',
  annexId: '00000000-0000-4000-8000-000000000021',
  serviceId: 'culto',
}
const hash = async (value: unknown) =>
  createHash('sha256').update(canonical(value)).digest('hex')
async function fixture(revision = 1) {
  const data = [
    {
      id: 'outline',
      kind: 'SERMON',
      sermon: { title: 'Bosquejo', body: `Texto original ${revision}` },
    },
    {
      id: 'reading',
      kind: 'SCRIPTURE',
      scripture: {
        reference: 'Capítulo QA',
        version: 'Original',
        text: 'Texto de prueba',
        source: 'LVM QA',
      },
    },
  ]
  const resources = await Promise.all(
    data.map(async (value) => ({
      id: value.id,
      kind: value.kind,
      sha256: await hash(value),
      bytes: Buffer.byteLength(canonical(value)),
    })),
  )
  const payload = {
    version: 1 as const,
    scope,
    serviceRevision: revision,
    assignmentRevision: 1,
    annexRevision: 1,
    rights: { kind: 'original', credit: 'LVM QA' },
    service: {
      schemaVersion: '0.1',
      id: 'culto',
      title: 'Culto',
      startsAt: '2026-11-29T12:00:00Z',
      setlist: { id: 'set', name: 'QA' },
    },
    resources,
    totalBytes: resources.reduce((n, r) => n + r.bytes, 0),
  }
  const manifest: Manifest = { ...payload, sha256: await hash(payload) }
  return {
    manifest,
    fetch: vi.fn(
      async (id: string) => data[resources.findIndex((r) => r.sha256 === id)],
    ),
  }
}
function harness() {
  const rows = new Map<string, string>()
  const storage = {
    read: async (key: string) => rows.get(key) ?? null,
    update: async (
      key: string,
      change: (raw: string | null) => string | null,
    ) => {
      const next = change(rows.get(key) ?? null)
      if (next === null) rows.delete(key)
      else rows.set(key, next)
    },
  }
  return { rows, store: createServicePackages(storage, hash) }
}
function dependencies(
  source: Awaited<ReturnType<typeof fixture>>,
  extra: Record<string, unknown> = {},
) {
  return {
    manifest: async () => source.manifest,
    resource: source.fetch,
    generation: crypto.randomUUID(),
    signal: new AbortController().signal,
    isCurrent: () => true,
    prepareShell: async () => {},
    ...extra,
  }
}
describe('complete offline service packages', () => {
  it('reuses unchanged resources only from a verified package in the same scope', async () => {
    const { store } = harness(),
      first = await fixture(),
      next = await fixture(2)
    await store.prepare(scope, dependencies(first))
    await store.prepare(scope, dependencies(next))
    expect(next.fetch).toHaveBeenCalledTimes(1)
    expect(next.fetch).toHaveBeenCalledWith(next.manifest.resources[0].sha256)
    expect((await store.read(scope))!.manifest.serviceRevision).toBe(2)
  })

  it('saves a complete ordered package and recovers it after recreating the repository', async () => {
    const { rows, store } = harness(),
      source = await fixture()
    await store.prepare(scope, dependencies(source))
    const recovered = await store.read(scope)
    expect(recovered?.manifest.resources.map((r) => r.id)).toEqual([
      'outline',
      'reading',
    ])
    expect(Object.keys(recovered!.resources)).toHaveLength(2)
    expect(JSON.parse(rows.get(packageKey(scope))!).staging).toBeNull()
  })
  it('resumes a failed preparation without downloading verified resources twice', async () => {
    const { store } = harness(),
      source = await fixture()
    const fetch = source.fetch
    source.fetch = vi.fn(async (id: string) => {
      if (id === source.manifest.resources[1].sha256)
        throw new Error('Network lost')
      return fetch(id)
    })
    await expect(store.prepare(scope, dependencies(source))).rejects.toThrow(
      'Network lost',
    )
    expect(await store.read(scope)).toBeNull()
    fetch.mockClear()
    source.fetch = fetch
    await store.prepare(scope, dependencies(source))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(source.manifest.resources[1].sha256)
  })
  it('preserves the previous complete package when updated content fails integrity', async () => {
    const { rows, store } = harness(),
      first = await fixture(),
      next = await fixture(2)
    await store.prepare(scope, dependencies(first))
    const previous = (await store.read(scope))!.manifest.sha256
    next.fetch = vi.fn(async () => ({
      id: 'outline',
      kind: 'SERMON',
      sermon: { title: 'Bad', body: 'tampered' },
    })) as typeof next.fetch
    await expect(store.prepare(scope, dependencies(next))).rejects.toThrow(
      'integrity',
    )
    expect((await store.read(scope))!.manifest.sha256).toBe(previous)
    expect(rows.size).toBe(1)
  })
  it('keeps the old revision when the server changes during preparation', async () => {
    const { store } = harness(),
      first = await fixture(),
      next = await fixture(2),
      latest = await fixture(3)
    await store.prepare(scope, dependencies(first))
    const manifest = vi
      .fn()
      .mockResolvedValueOnce(next.manifest)
      .mockResolvedValueOnce(latest.manifest)
    await expect(
      store.prepare(scope, dependencies(next, { manifest })),
    ).rejects.toMatchObject({ status: 409 })
    expect((await store.read(scope))!.manifest.serviceRevision).toBe(1)
  })
  it('rejects a manifest for another account or annex and never exposes a different cached scope', async () => {
    const { store, rows } = harness(),
      source = await fixture()
    await store.prepare(scope, dependencies(source))
    for (const change of [
      { userId: '00000000-0000-4000-8000-000000000002' },
      { annexId: '00000000-0000-4000-8000-000000000022' },
    ]) {
      const other = { ...scope, ...change }
      expect(await store.read(other)).toBeNull()
      await expect(store.prepare(other, dependencies(source))).rejects.toThrow(
        'manifest',
      )
      rows.set(packageKey(other), rows.get(packageKey(scope))!)
      await expect(store.read(other)).rejects.toThrow('manifest')
    }
  })
  it('does not commit after cancellation or an account/scope change', async () => {
    const { store } = harness(),
      source = await fixture(),
      controller = new AbortController()
    await expect(
      store.prepare(
        scope,
        dependencies(source, {
          signal: controller.signal,
          onProgress: () => controller.abort(),
        }),
      ),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(await store.read(scope)).toBeNull()
    let current = true
    await expect(
      store.prepare(
        scope,
        dependencies(source, {
          isCurrent: () => current,
          prepareShell: async () => {
            current = false
          },
        }),
      ),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(await store.read(scope)).toBeNull()
  })
  it('a late operation cannot replace a newer preparation from another tab', async () => {
    const { store } = harness(),
      first = await fixture(),
      next = await fixture(2)
    let finish!: (value: unknown) => void
    const pending = new Promise((resolve) => {
      finish = resolve
    })
    const started = vi.fn()
    const old = store.prepare(
      scope,
      dependencies(first, {
        resource: async () => {
          started()
          return pending
        },
      }),
    )
    const rejected = expect(old).rejects.toThrow('newer preparation')
    await vi.waitFor(() => expect(started).toHaveBeenCalled())
    await store.prepare(scope, dependencies(next))
    finish(await first.fetch(first.manifest.resources[0].sha256))
    await rejected
    expect((await store.read(scope))!.manifest.serviceRevision).toBe(2)
  })
  it('refuses corrupted saved bytes and surfaces storage failures', async () => {
    const { rows, store } = harness(),
      source = await fixture()
    await store.prepare(scope, dependencies(source))
    const state = JSON.parse(rows.get(packageKey(scope))!)
    state.active.resources[source.manifest.resources[0].sha256].sermon.body =
      'changed'
    rows.set(packageKey(scope), JSON.stringify(state))
    await expect(store.read(scope)).rejects.toThrow('integrity')
    const unavailable = createServicePackages(
      {
        read: async () => null,
        update: async () => {
          throw new Error('Quota')
        },
      },
      hash,
    )
    await expect(
      unavailable.prepare(scope, dependencies(source)),
    ).rejects.toThrow('Quota')
  })
})
