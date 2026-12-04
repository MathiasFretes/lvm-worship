import { it, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import {
  canonical,
  packageKey,
  type Manifest,
} from '@lavozmisionera/core/setlists/servicePackages'
import { createNativeServicePackages } from '../nativeServicePackages'
import { createWorshipExchangeRepository } from '@lavozmisionera/core/setlists/worshipExchange'
import { createNativePackageAccess } from '../nativePackageAccess'

const scope = {
  userId: '00000000-0000-4000-8000-000000000001',
  churchId: '00000000-0000-4000-8000-000000000011',
  annexId: '00000000-0000-4000-8000-000000000021',
  serviceId: 'culto/qa',
}
const hash = async (value: unknown) =>
  createHash('sha256').update(canonical(value)).digest('hex')
const content = {
  id: 'outline',
  kind: 'SERMON',
  sermon: { title: 'Bosquejo QA', body: 'Texto original' },
}
async function setup() {
  const resourceHash = await hash(content)
  const payload = {
    version: 1 as const,
    scope,
    serviceRevision: 1,
    assignmentRevision: 1,
    annexRevision: 1,
    rights: { kind: 'original', credit: 'LVM QA' },
    service: {
      schemaVersion: '0.1',
      id: scope.serviceId,
      title: 'Culto QA',
      startsAt: '2026-11-30T20:00:00-03:00',
      setlist: { id: 'qa', name: 'QA' },
    },
    resources: [
      {
        id: content.id,
        kind: content.kind,
        sha256: resourceHash,
        bytes: Buffer.byteLength(canonical(content)),
      },
    ],
    totalBytes: Buffer.byteLength(canonical(content)),
  }
  const manifest: Manifest = { ...payload, sha256: await hash(payload) }
  const rows = new Map<string, string>(),
    storage = {
      read: async (key: string) => rows.get(key) ?? null,
      keys: async () => [...rows.keys()],
      update: async (
        key: string,
        change: (raw: string | null) => string | null,
      ) => {
        const next = change(rows.get(key) ?? null)
        if (next === null) rows.delete(key)
        else rows.set(key, next)
      },
    }
  let owner: string | null = scope.userId,
    status = 200,
    failResource = false
  const request = vi.fn(async (path: string, _init: RequestInit) => {
    if (status !== 200) return new Response('{}', { status })
    if (path.endsWith('/offline')) return new Response(JSON.stringify(manifest))
    if (failResource) throw new Error('Offline')
    return new Response(JSON.stringify(content))
  })
  const reopen = () => createNativeServicePackages({
    storage,
    hash,
    currentUserId: () => owner,
    request,
    uuid: () => String(Math.random()),
  })
  const repo = reopen()
  return {
    repo,
    reopen,
    rows,
    request,
    manifest,
    storage,
    setOwner: (next: string | null) => {
      owner = next
    },
    deny: () => {
      status = 403
    },
    allow: () => { status = 200 },
    fail: () => {
      failResource = true
    },
    reconnect: () => {
      failResource = false
    },
  }
}
it('uses existing authenticated device request with account scope and no cache; recovers content after reopening', async () => {
  const app = await setup(),
    signal = new AbortController().signal
  const saved = await app.repo.prepare(scope, signal)
  expect(saved.resources).toHaveProperty(app.manifest.resources[0].sha256)
  expect(app.request).toHaveBeenCalledWith(
    expect.stringContaining('/services/culto%2Fqa/offline'),
    expect.objectContaining({
      method: 'GET',
      cache: 'no-store',
      headers: { 'X-LVM-Account': scope.userId },
    }),
  )
  expect(await app.repo.read(scope)).toEqual(saved)
  expect(await app.repo.list()).toEqual([saved])
})
it('resumes an interrupted stage without treating it as a complete download', async () => {
  const app = await setup()
  app.fail()
  await expect(
    app.repo.prepare(scope, new AbortController().signal),
  ).rejects.toThrow('Offline')
  expect(await app.repo.read(scope)).toBeNull()
  app.reconnect()
  expect(
    (await app.repo.prepare(scope, new AbortController().signal)).manifest
      .sha256,
  ).toBe(app.manifest.sha256)
})
it('fails closed for a different account and never makes its old request', async () => {
  const app = await setup()
  app.setOwner('00000000-0000-4000-8000-000000000002')
  await expect(
    app.repo.prepare(scope, new AbortController().signal),
  ).rejects.toMatchObject({ name: 'AbortError' })
  await expect(app.repo.read(scope)).rejects.toMatchObject({
    name: 'AbortError',
  })
  expect(app.request).not.toHaveBeenCalled()
})
it('denied revalidation removes the downloaded record, including staging', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  app.deny()
  await expect(
    app.repo.checkAccess(scope, new AbortController().signal),
  ).rejects.toMatchObject({ status: 403 })
  expect(app.rows.size).toBe(0)
})
it('keeps a rejected package inaccessible when file cleanup fails, until fresh authorization succeeds', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  const update = app.storage.update
  app.storage.update = async (key, change) => {
    const next = change(app.rows.get(key) ?? null)
    if (next === null) throw new Error('Storage unavailable')
    await update(key, () => next)
  }
  app.deny()
  await expect(app.repo.checkAccess(scope, new AbortController().signal)).rejects.toMatchObject({ status: 403, cleanupFailed: true })
  expect(app.rows.size).toBeGreaterThan(0)
  await expect(app.repo.read(scope)).rejects.toMatchObject({ status: 403 })
  expect(await app.repo.list()).toEqual([])
  const restarted = app.reopen()
  await expect(restarted.read(scope)).rejects.toMatchObject({ status: 428, requiresRevalidation: true })
  expect(await restarted.list()).toEqual([])
  app.storage.update = update
  app.allow()
  await restarted.checkAccess(scope, new AbortController().signal)
  expect(await restarted.read(scope)).not.toBeNull()
})
it('does not let a delayed successful access check undo a newer rejection', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  let finish!: (response: Response) => void
  app.request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const older = app.repo.checkAccess(scope, new AbortController().signal)
  const rejected = expect(older).rejects.toMatchObject({ status: 403 })
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  app.deny()
  await expect(app.repo.checkAccess(scope, new AbortController().signal)).rejects.toMatchObject({ status: 403 })
  finish(new Response(JSON.stringify(app.manifest)))
  await rejected
  await expect(app.repo.read(scope)).rejects.toMatchObject({ status: 403 })
})

it('does not return a disk read that completes after access was rejected', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  const raw = app.rows.get(packageKey(scope))!
  let finish!: (raw: string) => void
  const read = app.storage.read
  let first = true
  app.storage.read = key => {
    if (!first) return read(key)
    first = false
    return new Promise(resolve => { finish = resolve })
  }
  const reading = app.repo.read(scope)
  const rejected = expect(reading).rejects.toMatchObject({ status: 403 })
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  app.deny()
  await expect(app.repo.checkAccess(scope, new AbortController().signal)).rejects.toMatchObject({ status: 403 })
  finish(raw)
  await rejected
})
it('account cleanup cancels a late resource before it can resurrect package storage', async () => {
  const app = await setup()
  let finish!: (r: Response) => void
  app.request
    .mockImplementationOnce(
      async () => new Response(JSON.stringify(app.manifest)),
    )
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )
  const preparation = app.repo.prepare(scope, new AbortController().signal)
  const rejected = expect(preparation).rejects.toMatchObject({
    name: 'AbortError',
  })
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  app.setOwner(null)
  await app.repo.clearAccount(scope.userId)
  finish(new Response(JSON.stringify(content)))
  await rejected
  expect(app.rows.size).toBe(0)
})
it('clears only the account packages and preserves another account and pending musical journal', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  const other = packageKey({
    ...scope,
    userId: '00000000-0000-4000-8000-000000000002',
  })
  app.rows.set(other, 'separate account')
  const journal = new Map([['musical-operation', 'pending']])
  await app.repo.clearAccount(scope.userId)
  expect(app.rows.has(other)).toBe(true)
  expect(app.rows.has(packageKey(scope))).toBe(false)
  expect(journal.get('musical-operation')).toBe('pending')
})
it('does not report success when durable storage fails', async () => {
  const app = await setup()
  app.storage.update = async () => {
    throw new Error('Storage full')
  }
  await expect(
    app.repo.prepare(scope, new AbortController().signal),
  ).rejects.toMatchObject({ status: 503, requiresRevalidation: true })
  expect(app.rows.size).toBe(0)
  expect(app.request).not.toHaveBeenCalled()
})

it('restores the prior offline grant after an ordinary network failure', async () => {
  const app = await setup()
  const saved = await app.repo.prepare(scope, new AbortController().signal)
  app.request.mockRejectedValueOnce(new Error('Offline'))
  await expect(app.repo.checkAccess(scope, new AbortController().signal)).rejects.toThrow('Offline')
  expect(await app.reopen().read(scope)).toEqual(saved)
})

it('inventories only local control metadata for this account, without returning private content', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  const other = packageKey({ ...scope, userId: '00000000-0000-4000-8000-000000000002' })
  app.rows.set(other, 'unreadable private content from another account')
  const entries = await app.repo.localEntries()
  expect(entries).toHaveLength(1)
  expect(entries[0].scope).toEqual(scope)
  expect(entries[0].state).toBe('saved')
  expect(entries[0].recordBytes).toBeGreaterThan(Buffer.byteLength(app.rows.get(packageKey(scope))!))
  expect(Object.keys(entries[0]).sort()).toEqual(['recordBytes', 'scope', 'state'])
  expect(JSON.stringify(entries)).not.toContain('Texto original')
  await app.repo.remove(scope)
  expect(await app.repo.localEntries()).toEqual([])
  expect(app.rows.get(other)).toBe('unreadable private content from another account')
})

it('allows explicit removal of interrupted, blocked and malformed records without contacting the API', async () => {
  const app = await setup()
  app.fail()
  await expect(app.repo.prepare(scope, new AbortController().signal)).rejects.toThrow('Offline')
  expect((await app.repo.localEntries())[0].state).toBe('incomplete')
  await createNativePackageAccess(app.storage).begin(packageKey(scope), 'blocked-check', () => undefined)
  expect((await app.repo.localEntries())[0].state).toBe('revalidation')
  const calls = app.request.mock.calls.length
  await app.repo.remove(scope)
  expect(await app.repo.localEntries()).toEqual([])
  app.rows.set(packageKey(scope), '{broken local record')
  expect((await app.repo.localEntries())[0].state).toBe('unreadable')
  await app.repo.remove(scope)
  expect(await app.repo.read(scope)).toBeNull()
  expect(app.request.mock.calls.length).toBe(calls)
})

it('deletion cancels the matching preparation and a delayed resource never recreates the download', async () => {
  const app = await setup()
  let finish!: (response: Response) => void
  app.request.mockImplementationOnce(async () => new Response(JSON.stringify(app.manifest)))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const preparing = app.repo.prepare(scope, new AbortController().signal)
  const rejected = expect(preparing).rejects.toMatchObject({ name: 'AbortError' })
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  await app.repo.remove(scope)
  finish(new Response(JSON.stringify(content)))
  await rejected
  expect(await app.repo.read(scope)).toBeNull()
  expect(await app.repo.localEntries()).toEqual([])
})

it('a delayed access check cannot restore a package explicitly removed by the user', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  let finish!: (response: Response) => void
  app.request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const checking = app.repo.checkAccess(scope, new AbortController().signal)
  const rejected = expect(checking).rejects.toMatchObject({ name: 'AbortError' })
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  await app.repo.remove(scope)
  finish(new Response(JSON.stringify(app.manifest)))
  await rejected
  expect(await app.repo.read(scope)).toBeNull()
})

it('deleting one download does not cancel a preparation of another service', async () => {
  const app = await setup()
  const otherScope = { ...scope, serviceId: 'other' }
  const { sha256: _digest, ...original } = app.manifest
  const payload = { ...original, scope: otherScope, service: { ...original.service, id: otherScope.serviceId } }
  const otherManifest = { ...payload, sha256: await hash(payload) }
  const pending = new Map<string, { finish(response: Response): void; signal: AbortSignal }>()
  app.request.mockImplementation(async (path, init) => {
    const id = path.includes('/services/other/') ? 'other' : 'first'
    if (path.endsWith('/offline')) return new Response(JSON.stringify(id === 'other' ? otherManifest : app.manifest))
    return new Promise(resolve => { pending.set(id, { finish: resolve, signal: init.signal as AbortSignal }) })
  })
  const first = app.repo.prepare(scope, new AbortController().signal)
  const rejected = expect(first).rejects.toMatchObject({ name: 'AbortError' })
  const second = app.repo.prepare(otherScope, new AbortController().signal)
  await vi.waitFor(() => expect(pending.size).toBe(2))
  await app.repo.remove(scope)
  expect(pending.get('first')!.signal.aborted).toBe(true)
  expect(pending.get('other')!.signal.aborted).toBe(false)
  for (const value of pending.values()) value.finish(new Response(JSON.stringify(content)))
  await rejected
  expect((await second).manifest.scope).toEqual(otherScope)
  expect((await app.repo.localEntries()).map(entry => entry.scope.serviceId)).toEqual(['other'])
})

it('retains an interrupted access marker across restart until a fresh check completes', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  let finish!: (response: Response) => void
  app.request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const pending = app.repo.checkAccess(scope, new AbortController().signal)
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  const restarted = app.reopen()
  await expect(restarted.read(scope)).rejects.toMatchObject({ status: 428 })
  finish(new Response(JSON.stringify(app.manifest)))
  await pending
  expect(await restarted.read(scope)).not.toBeNull()
})
it('does not return old-account content when identity changes during the final disk commit', async () => {
  const app = await setup(),
    update = app.storage.update
  let finish!: () => void
  app.storage.update = async (key, change) => {
    const next = change(app.rows.get(key) ?? null)
    if (next && JSON.parse(next).active)
      await new Promise<void>((resolve) => {
        finish = resolve
      })
    await update(key, () => next)
  }
  const download = app.repo.prepare(scope, new AbortController().signal)
  const rejected = expect(download).rejects.toMatchObject({
    name: 'AbortError',
  })
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  app.setOwner(null)
  app.repo.invalidate()
  finish()
  await rejected
  await app.repo.clearAccount(scope.userId)
  expect(app.rows.size).toBe(0)
})

it('removes real package content on logout while preserving the exact queued musical operation for its owner', async () => {
  const app = await setup()
  await app.repo.prepare(scope, new AbortController().signal)
  const values = new Map<string, string>()
  let owner: string | null = scope.userId
  const context = { schemaVersion: '0.1' as const, serviceId: scope.serviceId, title: 'QA', startsAt: '2026-12-01T20:00:00-03:00', setlistId: 'qa', name: 'Ensayo' }
  const request = vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith('get_service_offline_settings')
    ? { church_id: scope.churchId, service_id: scope.serviceId, annex_id: scope.annexId }
    : { context, revision: 0, serviceRevision: 1, canPrepare: true, plan: null, annexId: scope.annexId })))
  const open = () => createWorshipExchangeRepository({
    scope: { ...scope, branchId: '00000000-0000-4000-8000-000000000031' },
    storage: { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value) } },
    isActive: () => owner === scope.userId, request,
    uuid: () => '00000000-0000-4000-8000-000000000041',
  })
  const journal = open()
  await journal.refresh()
  await journal.edit(draft => ({ ...draft, entries: [{ id: '00000000-0000-4000-8000-000000000051', song: { id: 'qa', title: 'QA', originalKey: 'C', chordpro_content: '[C]Texto original' }, toKey: 'G', notes: 'Nota privada' }] }))
  const queued = await journal.queue()
  const original = [...values.entries()]
  const calls = request.mock.calls.length
  journal.dispose()
  owner = null
  app.setOwner(null)
  await app.repo.clearAccount(scope.userId)
  expect(await app.repo.list()).toEqual([])
  expect(app.rows.size).toBe(0)
  expect([...values.entries()]).toEqual(original)
  owner = '00000000-0000-4000-8000-000000000002'
  await expect(open().read()).rejects.toThrow()
  owner = scope.userId
  const restored = open()
  expect((await restored.read()).pending).toEqual(queued.pending)
  expect((await restored.read()).draft!.entries[0].notes).toBe('Nota privada')
  expect(request.mock.calls.length).toBe(calls)
  restored.dispose()
})
