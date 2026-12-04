import { expect, it, vi } from 'vitest'
import { createNativeDraftRecovery } from '@lavozmisionera/core/setlists/nativeDraftRecovery'
import { buildConnectedWorshipPlan, createWorshipExchangeRepository } from '@lavozmisionera/core/setlists/worshipExchange'

const scope = { userId: 'musician', churchId: '00000000-0000-4000-8000-000000000011', branchId: '00000000-0000-4000-8000-000000000012', annexId: '00000000-0000-4000-8000-000000000013', serviceId: 'service-1' }
const id = '00000000-0000-4000-8000-000000000014'
const context = { schemaVersion: '0.1' as const, serviceId: scope.serviceId, setlistId: 'set-1', name: 'Ensayo', title: 'Culto', startsAt: '2026-11-30T20:00:00-03:00' }
const draft = { context, entries: [{ id, song: { id: 'song-1', title: 'Canción', originalKey: 'C', chordpro_content: '{start_of_verse}\n[C]Canción de prueba\n{end_of_verse}' }, toKey: 'D', notes: 'Entrada suave' }] }
const manualKey = `lvm.worship.service-draft.v1.${scope.userId}`
const connectedKey = `lvm.worship.connected.v1:${JSON.stringify([scope.userId, scope.churchId, scope.serviceId, scope.branchId])}`
function setup() {
  const values = new Map<string, string>([[manualKey, JSON.stringify(draft)]])
  const storage = { getItem: vi.fn(async (key: string) => values.get(key) ?? null), setItem: vi.fn(async (key: string, raw: string) => { values.set(key, raw) }) }
  let active = true
  const uuid = () => '00000000-0000-4000-8000-000000000099'
  const recovery = createNativeDraftRecovery({ scope, storage, isActive: () => active, uuid })
  const journal = () => ({ version: 1, scope: { userId: scope.userId, churchId: scope.churchId, serviceId: scope.serviceId, branchId: scope.branchId }, draft, exchange: { context, revision: 0, serviceRevision: 1, canPrepare: true }, generation: 1, savedGeneration: 0, localRevision: 1, pending: null, conflict: null })
  return { values, storage, recovery, journal, uuid, deactivate: () => { active = false } }
}

it('copies private notes and transposed music with fresh occurrence IDs, preserving the original bytes', async () => {
  const { recovery, storage, values } = setup()
  const original = values.get(manualKey)
  const preview = (await recovery.preview('manual', context))!
  preview.draft.entries[0].notes = 'Tampered preview'
  const entries = await recovery.confirm(preview, context)
  expect(entries[0]).toMatchObject({ id: '00000000-0000-4000-8000-000000000099', toKey: 'D', notes: 'Entrada suave' })
  const plan = buildConnectedWorshipPlan({ context, entries })
  expect(plan.songs[0].key).toBe('D')
  expect(JSON.stringify(plan)).not.toContain('Entrada suave')
  expect(values.get(manualKey)).toBe(original)
  expect(storage.setItem).not.toHaveBeenCalled()
})

it('reads only the current account / church / service / branch legacy keys', async () => {
  const { recovery, storage } = setup()
  expect(await recovery.preview('connected', context)).toBeNull()
  expect(storage.getItem).toHaveBeenCalledExactlyOnceWith(connectedKey)
})

it('rejects changed source content and pending operations, without cancelling them', async () => {
  const { recovery, values, journal, storage } = setup()
  const preview = (await recovery.preview('manual', context))!
  values.set(manualKey, JSON.stringify({ ...draft, entries: [{ ...draft.entries[0], notes: 'Changed' }] }))
  await expect(recovery.confirm(preview, context)).rejects.toThrow('service.recovery.changed')
  const pending = { id, generation: 1, input: { plan: buildConnectedWorshipPlan(draft), revision: 0, serviceRevision: 1 } }
  values.set(connectedKey, JSON.stringify({ ...journal(), pending }))
  await expect(recovery.preview('connected', context)).rejects.toThrow('service.recovery.pending')
  expect(storage.setItem).not.toHaveBeenCalled()
})

it('rejects a different service, setlist, journal account and annex', async () => {
  const { recovery, values, journal } = setup()
  for (const changed of [{ serviceId: 'other' }, { setlistId: 'other' }]) {
    values.set(manualKey, JSON.stringify({ ...draft, context: { ...context, ...changed } }))
    await expect(recovery.preview('manual', context)).rejects.toThrow('service.recovery.invalid')
  }
  values.set(connectedKey, JSON.stringify({ ...journal(), scope: { ...journal().scope, userId: 'other' } }))
  await expect(recovery.preview('connected', context)).rejects.toThrow('service.recovery.invalid')
  values.set(connectedKey, JSON.stringify({ ...journal(), exchange: { ...journal().exchange, annexId: id } }))
  await expect(recovery.preview('connected', context)).rejects.toThrow('service.recovery.invalid')
})

it('rejects corrupt / oversized data, duplicate occurrence IDs and invalid notes', async () => {
  const { recovery, values } = setup()
  for (const raw of ['{', 'x'.repeat(1000001), JSON.stringify({ ...draft, entries: [draft.entries[0], draft.entries[0]] }), JSON.stringify({ ...draft, entries: [{ ...draft.entries[0], notes: 'x'.repeat(10001) }] })]) {
    values.set(manualKey, raw)
    await expect(recovery.preview('manual', context)).rejects.toThrow('service.recovery.invalid')
  }
})

it('stops on account changes between preview and confirmation', async () => {
  const { recovery, deactivate } = setup()
  const preview = (await recovery.preview('manual', context))!
  deactivate()
  await expect(recovery.confirm(preview, context)).rejects.toThrow('service.recovery.changed')
})

it('rejects an account switch while storage is being read', async () => {
  let active = true
  const recovery = createNativeDraftRecovery({ scope, uuid: () => id, isActive: () => active,
    storage: { getItem: async () => { active = false; return JSON.stringify(draft) } } })
  await expect(recovery.preview('manual', context)).rejects.toThrow('service.recovery.changed')
})

it('preserves both copies on a storage failure and blocks a pending destination', async () => {
  const { recovery, values, journal, storage, uuid } = setup()
  const entries = await recovery.confirm((await recovery.preview('manual', context))!, context)
  const destinationKey = `lvm.worship.connected.v1:${JSON.stringify([scope.userId, scope.churchId, scope.serviceId, scope.branchId, scope.annexId])}`
  const original = JSON.stringify({ ...journal(), scope, exchange: { ...journal().exchange, annexId: scope.annexId } })
  values.set(destinationKey, original)
  storage.setItem.mockRejectedValueOnce(new Error('Disk full'))
  const destination = createWorshipExchangeRepository({ scope, storage, uuid, request: vi.fn(), isActive: () => true })
  await expect(destination.replaceEntries(entries, 1)).rejects.toThrow('Disk full')
  expect(values.get(destinationKey)).toBe(original)
  expect(values.get(manualKey)).toBe(JSON.stringify(draft))
  values.set(destinationKey, JSON.stringify({ ...JSON.parse(original), pending: { id, generation: 1, input: { plan: buildConnectedWorshipPlan(draft), revision: 0, serviceRevision: 1 } } }))
  await expect(destination.replaceEntries(entries, 1)).rejects.toMatchObject({ status: 409 })
})

it('copies an old connected draft locally without requests and refuses concurrent destination changes', async () => {
  const { recovery, values, journal, storage, uuid } = setup()
  values.set(connectedKey, JSON.stringify(journal()))
  const preview = (await recovery.preview('connected', context))!
  const entries = await recovery.confirm(preview, context)
  const destinationKey = `lvm.worship.connected.v1:${JSON.stringify([scope.userId, scope.churchId, scope.serviceId, scope.branchId, scope.annexId])}`
  values.set(destinationKey, JSON.stringify({ ...journal(), scope, exchange: { ...journal().exchange, annexId: scope.annexId } }))
  const request = vi.fn()
  const destination = createWorshipExchangeRepository({ scope, storage, uuid, request, isActive: () => true })
  await destination.edit(current => ({ ...current, entries: [{ ...current.entries[0], notes: 'Newer edit' }] }))
  await expect(destination.replaceEntries(entries, 1)).rejects.toMatchObject({ status: 409 })
  expect((await destination.read()).draft!.entries[0].notes).toBe('Newer edit')
  const next = await destination.replaceEntries(entries, 2)
  expect(next.pending).toBeNull()
  expect(next.draft!.entries[0].notes).toBe('Entrada suave')
  expect(request).not.toHaveBeenCalled()
  expect(values.get(connectedKey)).toBe(JSON.stringify(journal()))
})
