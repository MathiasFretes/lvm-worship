import { expect, it, vi } from 'vitest'
import { createWorshipExchangeRepository, buildConnectedWorshipPlan } from '@lavozmisionera/core/setlists/worshipExchange'
import type { PackageContent } from '@lavozmisionera/core/setlists/servicePackages'
import { offlineWorshipEditorReady, prepareOfflineWorshipEditor } from '../offlineWorshipEditor'

const userId = '00000000-0000-4000-8000-000000000001', churchId = '00000000-0000-4000-8000-000000000002', annexId = '00000000-0000-4000-8000-000000000003'
const scope = { userId, churchId, annexId, serviceId: 'culto/qa', branchId: '00000000-0000-4000-8000-000000000000' }
const context = { schemaVersion: '0.1', serviceId: scope.serviceId, title: 'Culto QA', startsAt: '2026-12-02T12:00:00Z', setlistId: 'set-qa', name: 'Ensayo' }
const song = { id: 'alba', key: 'D', title: 'Alba QA', sections: [{ kind: 'verse', label: 'Estrofa', lines: [{ text: '😀 [literal] cantamos', chords: [{ symbol: 'D/F#', index: 3 }] }] }] }
const content = {
  manifest: { version: 1, scope: { userId, churchId, annexId, serviceId: scope.serviceId }, serviceRevision: 2, assignmentRevision: 1, annexRevision: 1, rights: { kind: 'original', credit: 'LVM QA' }, service: { schemaVersion: '0.1', id: scope.serviceId, title: context.title, startsAt: context.startsAt, setlist: { id: context.setlistId, name: context.name } }, resources: [{ id: 'one', kind: 'SONG', sha256: 'a'.repeat(64), bytes: 200 }, { id: 'two', kind: 'SONG', sha256: 'a'.repeat(64), bytes: 200 }], totalBytes: 400, sha256: 'b'.repeat(64) },
  resources: { ['a'.repeat(64)]: { kind: 'SONG', song } }, savedAt: context.startsAt,
} as PackageContent

function setup() {
  const rows = new Map<string, string>()
  let sequence = 100, online = true, active = true, failWrite = false
  const uuid = () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`
  const storage = { getItem: async (key: string) => rows.get(key) ?? null, setItem: async (key: string, raw: string) => { if (failWrite) throw new Error('Disk full'); rows.set(key, raw) } }
  const exchange = { context, revision: 0, serviceRevision: 2, canPrepare: true, annexId, plan: null }
  const request = vi.fn(async () => { if (!online) throw new Error('Offline'); return new Response(JSON.stringify(exchange)) })
  const open = (next = scope) => createWorshipExchangeRepository({ scope: next, storage, uuid, request, isActive: () => active })
  return { rows, open, uuid, request, exchange, disconnect: () => { online = false }, switchAccount: () => { active = false }, failWrites: () => { failWrite = true } }
}

it('prepares a fresh editor from a real exchange, restarts offline and preserves repeated songs and literal chord offsets', async () => {
  const app = setup(), repo = app.open()
  const initial = await prepareOfflineWorshipEditor(content, repo, app.uuid)
  expect(offlineWorshipEditorReady(initial)).toBe(true)
  expect(initial.pending).toBeNull()
  expect(initial.draft!.entries).toHaveLength(2)
  expect(new Set(initial.draft!.entries.map(row => row.id)).size).toBe(2)
  expect(initial.draft!.entries[0].snapshot!.sections).toEqual(song.sections)
  repo.dispose(); app.disconnect()
  const reopened = app.open()
  expect(offlineWorshipEditorReady(await reopened.read())).toBe(true)
  await reopened.edit(draft => ({ ...draft, entries: draft.entries.map((entry, index) => index ? entry : { ...entry, toKey: 'E' }) }))
  const queued = await reopened.queue()
  expect(queued.pending!.input.plan.songs.map(item => item.key)).toEqual(['E', 'D'])
  expect(buildConnectedWorshipPlan(queued.draft!).songs[0].sections[0].lines[0].text).toBe(song.sections[0].lines[0].text)
  await expect(reopened.flush()).rejects.toThrow('Offline')
  expect((await app.open().read()).pending).toEqual(queued.pending)
  expect(app.request).toHaveBeenCalledTimes(2)
})

it('does not replace edits, a deliberately empty draft, pending UUIDs or conflict state when downloading again', async () => {
  const app = setup(), repo = app.open()
  await prepareOfflineWorshipEditor(content, repo, app.uuid)
  await repo.edit(draft => ({ ...draft, entries: draft.entries.slice(0, 1) }))
  const queued = await repo.queue()
  app.request.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Changed' }), { status: 409 }))
  await expect(repo.flush()).rejects.toMatchObject({ status: 409 })
  const before = await repo.read()
  expect(await prepareOfflineWorshipEditor(content, app.open(), app.uuid)).toEqual(before)
  expect((await repo.read()).pending!.id).toBe(queued.pending!.id)
  await repo.cancelPending(); await repo.edit(draft => ({ ...draft, entries: [] }))
  const empty = await repo.read()
  expect(await prepareOfflineWorshipEditor(content, repo, app.uuid)).toEqual(empty)
})

it('rejects another account, annex, church or service before any network or storage write', async () => {
  for (const change of [{ userId: churchId }, { churchId: annexId }, { annexId: churchId }, { serviceId: 'other' }]) {
    const app = setup()
    await expect(prepareOfflineWorshipEditor({ ...content, manifest: { ...content.manifest, scope: { ...content.manifest.scope, ...change } } }, app.open(), app.uuid)).rejects.toThrow('scope mismatch')
    expect(app.rows.size).toBe(0); expect(app.request).not.toHaveBeenCalled()
  }
})

it('never grants prepare permission from a downloaded package', async () => {
  const app = setup(); app.exchange.canPrepare = false
  await expect(prepareOfflineWorshipEditor(content, app.open(), app.uuid)).rejects.toMatchObject({ status: 403 })
  expect(offlineWorshipEditorReady(await app.open().read())).toBe(false)
})

it('does not mark a mismatched service revision as ready, including after retry or restart', async () => {
  const app = setup(); app.exchange.serviceRevision = 3
  for (let i = 0; i < 2; i++) await expect(prepareOfflineWorshipEditor(content, app.open(), app.uuid)).rejects.toMatchObject({ status: 409 })
  const saved = await app.open().read()
  expect(offlineWorshipEditorReady(saved)).toBe(false); expect(saved.draft!.entries).toEqual([])
})

it('preserves a concurrent edit instead of seeding over it', async () => {
  const app = setup(), repo = app.open()
  await repo.refresh()
  const other = app.open()
  await other.edit(draft => ({ ...draft, entries: [] }))
  const before = await other.read()
  expect(await repo.initializeOfflineEntries([], 2, context.setlistId)).toEqual(before)
})

it('does not announce readiness on persistence failure or account switch', async () => {
  const app = setup(); app.failWrites()
  await expect(prepareOfflineWorshipEditor(content, app.open(), app.uuid)).rejects.toThrow('Disk full')
  expect(app.rows.size).toBe(0)
  const switched = setup(); switched.switchAccount()
  await expect(prepareOfflineWorshipEditor(content, switched.open(), switched.uuid)).rejects.toMatchObject({ status: 409 })
  expect(switched.rows.size).toBe(0)
})
