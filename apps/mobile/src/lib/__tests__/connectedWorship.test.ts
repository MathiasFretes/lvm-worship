import { expect, it, vi } from 'vitest'
import { buildConnectedWorshipPlan, createWorshipExchangeRepository, type ConnectedWorshipDraft } from '@lavozmisionera/core/setlists/worshipExchange'
import type { SelectedArrangement } from '@lavozmisionera/core/setlists/arrangementVersions'

const churchId = '00000000-0000-4000-8000-000000000011'
const branchId = '00000000-0000-4000-8000-000000000012'
const entryId = '00000000-0000-4000-8000-000000000013'
const otherId = '00000000-0000-4000-8000-000000000014'
const scope = { userId: 'musician', churchId, serviceId: 'culto/uno', branchId }
const context = { schemaVersion: '0.1' as const, serviceId: scope.serviceId, title: 'Culto', startsAt: '2026-11-22T20:00:00-03:00', setlistId: 'set-1', name: 'Ensayo' }
const exchange = { context, revision: 0, serviceRevision: 1, canPrepare: true, plan: null, annexId: '00000000-0000-4000-8000-000000000015' }
const song = { id: 'alba', title: 'Alba', originalKey: 'D', chordpro_content: '{key:D}\n[D]Sale el sol 😀 [A]hoy' }
const add = (draft: ConnectedWorshipDraft): ConnectedWorshipDraft => ({ ...draft, entries: [...draft.entries, { id: draft.entries.length ? otherId : entryId, song, toKey: draft.entries.length ? 'G' : 'E' }] })
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const annexId = '00000000-0000-4000-8000-000000000015'
const selected: SelectedArrangement = { churchId, annexId, id: otherId, revision: 2, name: 'Acústico', snapshot: {
  songId: '00000000-0000-4000-8000-000000000016', title: 'Canción versionada', key: 'G', arrangement: [2],
  sections: [{ kind: 'chorus', label: 'Coro', lines: [{ text: '😀 [literal] Cantamos', chords: [{ symbol: 'G/B', index: 3 }] }] }],
} }
const addVersion = (draft: ConnectedWorshipDraft): ConnectedWorshipDraft => ({ ...draft, entries: [...draft.entries, {
  id: otherId, song: { id: selected.snapshot.songId, title: selected.snapshot.title, originalKey: 'G', chordpro_content: '' }, arrangement: selected, toKey: 'A',
}] })

function setup() {
  const values = new Map<string, string>()
  let active = true
  let offline = false
  let writeError = false
  let sequence = 100
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => { if (writeError) throw new Error('Storage full'); values.set(key, value) },
  }
  const request = vi.fn<typeof fetch>().mockImplementation(async (_path, init) => {
    if (offline) throw new Error('Offline')
    if (init?.method === 'PUT') {
      const persisted = JSON.parse([...values.values()][0])
      expect(persisted.pending.id).toBe(new Headers(init.headers).get('X-LVM-Operation'))
      return response({ ...exchange, revision: 1, plan: JSON.parse(String(init.body)).plan })
    }
    return response(exchange)
  })
  const options = { scope, storage, request: (path: string, init: RequestInit) => request(path, init), uuid: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`, isActive: () => active }
  const open = (nextScope: typeof scope & { annexId?: string } = scope) => createWorshipExchangeRepository({ ...options, scope: nextScope,
    request: (path: string, init: RequestInit) => path === '/api/data/rpc/get_service_offline_settings'
      ? Promise.resolve(response({ church_id: nextScope.churchId, service_id: nextScope.serviceId, annex_id: nextScope.annexId })) : options.request(path, init),
  })
  return { open, request, values, storage, disconnect: () => { offline = true }, reconnect: () => { offline = false }, switchAccount: () => { active = false }, failStorage: () => { writeError = true } }
}

it.each([false, true])('accepts the Service-owned versioned name without overwriting newer edits (legacy journal=%s)', async legacy => {
  const app = setup()
  const repo = app.open({ ...scope, annexId })
  await repo.refresh()
  await repo.edit(draft => addVersion({ ...draft, context: { ...draft.context, name: 'Earlier musical name' } }))
  const queued = await repo.queue()
  expect(queued.pending!.input.plan.name).toBe(context.name)
  if (legacy) {
    const [key, value] = [...app.values.entries()][0]
    const stored = JSON.parse(value)
    stored.pending.input.plan.name = 'Earlier musical name'
    app.values.set(key, JSON.stringify(stored))
  }
  let finish!: (value: Response) => void
  app.request.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve }))
  const sending = repo.flush()
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  await repo.edit(draft => ({ ...draft, context: { ...draft.context, name: 'New unsent local name' } }))
  finish(response({ ...exchange, revision: 1, plan: queued.pending!.input.plan }))
  const saved = await sending
  expect(saved.pending).toBeNull()
  expect(saved.savedGeneration).toBe(queued.generation)
  expect(saved.generation).toBeGreaterThan(saved.savedGeneration)
  expect(saved.draft!.context.name).toBe('New unsent local name')
})

it('recovers the exact durable operation after offline restart and scopes its native request', async () => {
  const app = setup()
  const repo = app.open()
  await repo.refresh()
  await repo.edit(add)
  const queued = await repo.queue()
  app.disconnect()
  await expect(repo.flush()).rejects.toThrow('Offline')
  repo.dispose()
  app.reconnect()
  const restored = app.open()
  expect((await restored.read()).pending).toEqual(queued.pending)
  const saved = await restored.flush()
  expect(saved.pending).toBeNull()
  expect(saved.savedGeneration).toBe(saved.generation)
  const [path, init] = app.request.mock.calls.at(-1)!
  expect(path).toBe(`/api/churches/${churchId}/services/culto%2Funo/worship`)
  expect(new Headers(init?.headers).get('X-LVM-Account')).toBe(scope.userId)
  expect(new Headers(init?.headers).get('X-LVM-Operation')).toBe(queued.pending!.id)
  expect(saved.draft!.entries[0].toKey).toBe('E')
})

it('keeps newer local edits while an earlier proposal is in flight and sends each occurrence', async () => {
  const app = setup()
  const repo = app.open()
  await repo.refresh()
  await repo.edit(add)
  const queued = await repo.queue()
  let finish!: (value: Response) => void
  app.request.mockImplementationOnce(async () => new Promise<Response>(resolve => { finish = resolve }))
  const sending = repo.flush()
  expect(repo.flush()).toBe(sending)
  await vi.waitFor(() => expect(finish).toBeDefined())
  await repo.edit(add)
  finish(response({ ...exchange, revision: 1, plan: queued.pending!.input.plan }))
  const acknowledged = await sending
  expect(acknowledged.draft!.entries).toHaveLength(2)
  expect(acknowledged.savedGeneration).toBe(1)
  expect(acknowledged.generation).toBe(2)
  const next = await repo.queue()
  expect(next.pending!.id).not.toBe(queued.pending!.id)
  expect(next.pending!.input.revision).toBe(1)
  expect(next.pending!.input.plan.songs.map((item: { key: string }) => item.key)).toEqual(['E', 'G'])
})

it('persists a 409 until explicit resolution, preserving the local draft through cancellation and refresh', async () => {
  const app = setup()
  const repo = app.open()
  await repo.refresh()
  await repo.edit(add)
  const queued = await repo.queue()
  app.request.mockResolvedValueOnce(response({ message: 'El culto cambió' }, 409))
  await expect(repo.flush()).rejects.toMatchObject({ status: 409 })
  const reopened = app.open()
  expect((await reopened.read()).pending).toEqual(queued.pending)
  const calls = app.request.mock.calls.length
  await expect(reopened.flush()).rejects.toMatchObject({ status: 409 })
  await expect(reopened.refresh()).rejects.toMatchObject({ status: 409 })
  expect(app.request).toHaveBeenCalledTimes(calls)
  const resolved = await reopened.cancelPending()
  expect(resolved.draft!.entries).toHaveLength(1)
  app.request.mockResolvedValueOnce(response({ ...exchange, revision: 2, serviceRevision: 3 }))
  await reopened.refresh()
  const retried = await reopened.queue()
  expect(retried.pending!.input.revision).toBe(2)
  expect(retried.pending!.input.serviceRevision).toBe(3)
  expect(retried.pending!.id).not.toBe(queued.pending!.id)
})

it('keeps accounts, churches, services and branches apart, without replacing file drafts', async () => {
  const app = setup()
  app.values.set('lvm.worship.service-draft.v1.musician', 'previous file draft')
  const repo = app.open()
  await repo.refresh()
  await repo.edit(add)
  for (const next of [{ ...scope, userId: 'other' }, { ...scope, churchId: otherId }, { ...scope, serviceId: 'other' }, { ...scope, branchId: otherId }]) {
    const state = await app.open(next).read()
    expect(state.draft).toBeNull()
    expect(state.pending).toBeNull()
  }
  expect(app.values.get('lvm.worship.service-draft.v1.musician')).toBe('previous file draft')
})

it('does not acknowledge old account responses, and disposal aborts its scoped request', async () => {
  const app = setup()
  const repo = app.open()
  await repo.refresh()
  await repo.edit(add)
  const queued = await repo.queue()
  let finish!: (value: Response) => void
  let signal: AbortSignal | null | undefined
  app.request.mockImplementationOnce(async (_path, init) => { signal = init?.signal; return new Promise<Response>(resolve => { finish = resolve }) })
  const sending = repo.flush()
  const failure = sending.catch(error => error)
  await vi.waitFor(() => expect(finish).toBeDefined())
  app.switchAccount()
  repo.dispose()
  expect(signal?.aborted).toBe(true)
  finish(response({ ...exchange, revision: 1 }))
  expect(await failure).toMatchObject({ status: 409 })
  await expect(repo.read()).rejects.toThrow('no longer active')
  expect(JSON.parse([...app.values.values()][0]).pending).toEqual(queued.pending)
})

it('does not send a proposal whose journal could not be persisted', async () => {
  const app = setup()
  const repo = app.open()
  await repo.refresh()
  await repo.edit(add)
  app.failStorage()
  await expect(repo.queue()).rejects.toThrow('Storage full')
  expect((await repo.flush()).pending).toBeNull()
  expect(app.request.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0)
})

it('serializes edits across repository instances and preserves pending work after permission revocation', async () => {
  const app = setup()
  const first = app.open()
  const second = app.open()
  await first.refresh()
  await Promise.all([first.edit(add), second.edit(add)])
  expect((await first.read()).draft!.entries).toHaveLength(2)
  const queued = await first.queue()
  app.request.mockResolvedValueOnce(response({ message: 'Forbidden' }, 403))
  await expect(first.flush()).rejects.toMatchObject({ status: 403 })
  expect((await second.read()).pending).toEqual(queued.pending)
  expect((await second.read()).draft!.entries).toHaveLength(2)
})

it('refuses read-only preparation and mismatched or corrupt contexts', async () => {
  const app = setup()
  const repo = app.open()
  app.request.mockResolvedValueOnce(response({ ...exchange, canPrepare: false }))
  await repo.refresh()
  await expect(repo.edit(add)).rejects.toMatchObject({ status: 403 })
  await expect(repo.queue()).rejects.toMatchObject({ status: 403 })
  app.request.mockResolvedValueOnce(response({ ...exchange, context: { ...context, serviceId: 'another' } }))
  await expect(repo.refresh()).rejects.toThrow('another service')
  const key = [...app.values.keys()][0]
  app.values.set(key, '{broken')
  await expect(repo.read()).rejects.toThrow()
  expect(app.values.get(key)).toBe('{broken')
})

it('does not downgrade the context when refresh responses arrive in reverse order', async () => {
  const app = setup()
  const repo = app.open()
  await repo.refresh()
  let finish!: (value: Response) => void
  app.request.mockImplementationOnce(async () => new Promise<Response>(resolve => { finish = resolve }))
  const older = repo.refresh()
  await vi.waitFor(() => expect(finish).toBeDefined())
  app.request.mockResolvedValueOnce(response({ ...exchange, revision: 2, serviceRevision: 3 }))
  await repo.refresh()
  finish(response({ ...exchange, revision: 1, serviceRevision: 2 }))
  const state = await older
  expect(state.exchange!.revision).toBe(2)
  expect(state.exchange!.serviceRevision).toBe(3)
})

it('keeps the operation when a successful HTTP reply acknowledges another revision', async () => {
  const app = setup()
  const repo = app.open()
  await repo.refresh()
  await repo.edit(add)
  const queued = await repo.queue()
  app.request.mockResolvedValueOnce(response({ ...exchange, revision: 9 }))
  await expect(repo.flush()).rejects.toThrow('Invalid Worship acknowledgement')
  expect((await repo.read()).pending).toEqual(queued.pending)
})

it('restores the server musical snapshot with repeated occurrences instead of starting an empty replacement', async () => {
  const source = setup()
  const prepared = source.open()
  await prepared.refresh()
  await prepared.edit(add)
  await prepared.edit(add)
  const plan = (await prepared.queue()).pending!.input.plan
  const target = setup()
  const repo = target.open()
  target.request.mockResolvedValueOnce(response({ ...exchange, revision: 1, plan }))
  const restored = await repo.refresh()
  expect(restored.draft!.entries.map(entry => entry.toKey)).toEqual(['E', 'G'])
  expect(new Set(restored.draft!.entries.map(entry => entry.id)).size).toBe(2)
  expect(restored.generation).toBe(restored.savedGeneration)
  const queued = await repo.queue()
  expect(queued.pending!.input.plan).toEqual(plan)
})

it('recovers mixed version selections in the same journal and replays their exact persisted UUID', async () => {
  const app = setup(), nextScope = { ...scope, annexId }
  const repo = app.open(nextScope)
  await repo.refresh(); await repo.edit(add); await repo.edit(addVersion)
  const queued = await repo.queue()
  expect(queued.pending!.selections).toHaveLength(2)
  expect(queued.pending!.input.plan.songs[1]).toMatchObject({ arrangement: [2], key: 'A', sections: [{ lines: [{ text: '😀 [literal] Cantamos', chords: [{ symbol: 'A/C#', index: 3 }] }] }] })
  app.disconnect()
  await expect(repo.flush()).rejects.toThrow('Offline')
  repo.dispose(); app.reconnect()
  const restored = app.open(nextScope)
  expect((await restored.read()).pending).toEqual(queued.pending)
  app.request.mockImplementationOnce(async (path, init) => {
    expect(path).toBe('/api/data/rpc/save_worship_arrangements')
    const body = JSON.parse(String(init?.body))
    expect(body.p_operation_id).toBe(queued.pending!.id)
    expect(body.p_selections.map((value: Record<string, unknown>) => Object.keys(value))).toEqual([['song'], ['arrangementId', 'revision', 'key']])
    const plan = JSON.parse(JSON.stringify(queued.pending!.input.plan))
    // PostgreSQL jsonb is free to return object keys in a different order.
    plan.songs[1] = Object.fromEntries(Object.entries(plan.songs[1]).reverse())
    return response({ ...exchange, revision: 1, plan })
  })
  const saved = await restored.flush()
  expect(saved.pending).toBeNull()
  expect(saved.draft!.entries[1].arrangement!.revision).toBe(2)
  expect(buildConnectedWorshipPlan(saved.draft!)).toEqual(queued.pending!.input.plan)
})

it('rejects cross-annex versions and does not read an annex journal as a legacy or other-annex draft', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  await repo.refresh(); await repo.edit(addVersion)
  await expect(repo.edit(draft => ({ ...draft, entries: draft.entries.map(entry => ({ ...entry, arrangement: { ...selected, annexId: otherId } })) }))).rejects.toThrow('scope')
  expect((await app.open().read()).draft).toBeNull()
  expect((await app.open({ ...scope, annexId: otherId }).read()).draft).toBeNull()
  const legacy = app.open(); await legacy.refresh()
  await expect(legacy.edit(addVersion)).rejects.toThrow('scope')
})

it('preserves newer version edits and a pending operation through bad acknowledgements and conflicts', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  await repo.refresh(); await repo.edit(addVersion)
  const queued = await repo.queue()
  app.request.mockResolvedValueOnce(response({ ...exchange, revision: 1, plan: { ...queued.pending!.input.plan, songs: [] } }))
  await expect(repo.flush()).rejects.toThrow('arrangement acknowledgement')
  expect((await repo.read()).pending).toEqual(queued.pending)
  let finish!: (value: Response) => void
  app.request.mockImplementationOnce(async () => new Promise<Response>(resolve => { finish = resolve }))
  const sending = repo.flush()
  await vi.waitFor(() => expect(finish).toBeDefined())
  await repo.edit(draft => ({ ...draft, entries: draft.entries.map(entry => ({ ...entry, toKey: 'G' })) }))
  finish(response({ ...exchange, revision: 1, plan: queued.pending!.input.plan }))
  const saved = await sending
  expect(saved.draft!.entries[0].toKey).toBe('G')
  expect(saved.generation).toBeGreaterThan(saved.savedGeneration)
  const next = await repo.queue()
  expect(next.pending!.id).not.toBe(queued.pending!.id)
  app.request.mockResolvedValueOnce(response({ message: 'Conflict' }, 409))
  await expect(repo.flush()).rejects.toMatchObject({ status: 409 })
  expect((await app.open({ ...scope, annexId }).read()).pending).toEqual(next.pending)
})

it('blocks tampered version operations and dispatch when persistence fails', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  await repo.refresh(); await repo.edit(addVersion); await repo.queue()
  const key = [...app.values.keys()][0], value = JSON.parse(app.values.get(key)!)
  value.pending.selections[0].version.revision = 0
  app.values.set(key, JSON.stringify(value))
  await expect(repo.flush()).rejects.toThrow()
  expect(app.request).toHaveBeenCalledTimes(1)
  const other = setup(), otherRepo = other.open({ ...scope, annexId })
  await otherRepo.refresh(); await otherRepo.edit(addVersion)
  other.failStorage()
  await expect(otherRepo.queue()).rejects.toThrow('Storage full')
  expect((await otherRepo.read()).pending).toBeNull()
  expect(other.request).toHaveBeenCalledTimes(1)
})

it('restores structured server lyrics and exact provenance without a ChordPro round-trip', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  const draft = addVersion({ context, entries: [] })
  const plan = buildConnectedWorshipPlan(draft)
  app.request.mockResolvedValueOnce(response({ ...exchange, revision: 4, plan }))
    .mockResolvedValueOnce(response([{ ordinal: 1, arrangementId: selected.id, revision: selected.revision }]))
    .mockResolvedValueOnce(response([{ id: selected.id, sourceSongId: selected.snapshot.songId, revision: selected.revision,
      document: { name: selected.name, genre: '', preparation: 'new', links: [], song: selected.snapshot } }]))
  const restored = await repo.refresh()
  expect(restored.draft!.entries[0].arrangement).toEqual(selected)
  expect(buildConnectedWorshipPlan(restored.draft!)).toEqual(plan)
  const queued = await repo.queue()
  expect(queued.pending!.selections![0]).toEqual({ version: selected, key: 'A' })
  expect(queued.pending!.input.plan).toEqual(plan)
})

it('rejects inconsistent provenance instead of silently treating it as an ordinary song', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  const plan = buildConnectedWorshipPlan(addVersion({ context, entries: [] }))
  plan.songs[0].sections[0].lines[0].text = 'Content does not match the recorded version'
  app.request.mockResolvedValueOnce(response({ ...exchange, revision: 4, plan }))
    .mockResolvedValueOnce(response([{ ordinal: 1, arrangementId: selected.id, revision: selected.revision }]))
    .mockResolvedValueOnce(response([{ id: selected.id, sourceSongId: selected.snapshot.songId, revision: selected.revision,
      document: { name: selected.name, genre: '', preparation: 'new', links: [], song: selected.snapshot } }]))
  await expect(repo.refresh()).rejects.toThrow('does not match')
  expect((await repo.read()).draft).toBeNull()
})

it('keeps literal unversioned server snapshots without inventing arrangement provenance', async () => {
  const app = setup(), repo = app.open()
  const plan = buildConnectedWorshipPlan(addVersion({ context, entries: [] }))
  app.request.mockResolvedValueOnce(response({ ...exchange, revision: 4, plan }))
  const restored = await repo.refresh()
  expect(restored.draft!.entries[0].arrangement).toBeUndefined()
  expect(restored.draft!.entries[0].snapshot).toEqual(plan.songs[0])
  expect((await repo.queue()).pending!.input.plan).toEqual(plan)
})

it('rejects a server context from another annex before adopting or persisting it', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  app.request.mockResolvedValueOnce(response({ ...exchange, annexId: otherId }))
  await expect(repo.refresh()).rejects.toMatchObject({ status: 409 })
  expect((await repo.read()).exchange).toBeNull()
  expect((await repo.read()).draft).toBeNull()
})

it('atomically replaces only the confirmed generation and never copies over a pending operation', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  const initial = await repo.refresh()
  const recovered = addVersion(initial.draft!).entries
  const copied = await repo.replaceEntries(recovered, initial.generation)
  expect(copied.draft!.entries[0].arrangement!.revision).toBe(2)
  expect(copied.draft!.context).toEqual(initial.draft!.context)
  await expect(repo.replaceEntries([], initial.generation)).rejects.toMatchObject({ status: 409 })
  const queued = await repo.queue()
  await expect(repo.replaceEntries([], copied.generation)).rejects.toMatchObject({ status: 409 })
  expect((await repo.read()).pending).toEqual(queued.pending)
  expect(app.request).toHaveBeenCalledTimes(1)
})

it('retains the old repertoire if persisting a recovered draft fails', async () => {
  const app = setup(), repo = app.open({ ...scope, annexId })
  await repo.refresh()
  const current = await repo.edit(add)
  app.failStorage()
  await expect(repo.replaceEntries(addVersion({ context, entries: [] }).entries, current.generation)).rejects.toThrow('Storage full')
  expect((await repo.read()).draft).toEqual(current.draft)
  expect((await repo.read()).generation).toBe(current.generation)
})
