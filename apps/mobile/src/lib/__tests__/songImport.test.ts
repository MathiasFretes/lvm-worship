import { beforeEach, expect, it, vi } from 'vitest'
import { previewSongImport } from '@lavozmisionera/core/songs/bulkImport'

import { createNativeSongImport } from '../nativeSongImport'
const deps = { user: 'musician', enabled: true, values: new Map<string, string>(), request: vi.fn(), n: 0 }
function openSongImport(accountId: string, isActive: () => boolean) {
  return createNativeSongImport({ accountId, enabled: deps.enabled, isActive, currentAccount: () => deps.user,
    uuid: () => `00000000-0000-4000-8000-${String(++deps.n).padStart(12, '0')}`, request: deps.request,
    storage: { getItem: async key => deps.values.get(key) || null, setItem: async (key, value) => { deps.values.set(key, value) } },
  })
}
const rows = () => previewSongImport([{ name: 'one.json', text: JSON.stringify({ title: 'Canto', artist: 'LVM', default_key: 'G', tags: ['Original'], chordpro_content: '[G]Letra propia' }) }], [])
beforeEach(() => {
  deps.values.clear(); deps.user = 'musician'; deps.enabled = true; deps.n = 0
  deps.request.mockReset().mockImplementation(async (_path, init) => {
    const input = JSON.parse(init.body)
    return Response.json({ kind: 'personal', row: { id: input.p_payload.id } })
  })
})

it('sends the durable native draft through the device transport without storing credentials', async () => {
  const repo = openSongImport('musician', () => true)
  await repo.prepare(rows())
  expect(deps.request).not.toHaveBeenCalled()
  await repo.run()
  const [path, init] = deps.request.mock.calls[0]
  expect(path).toBe('/api/data/rpc/mutate_editor_song')
  expect(JSON.parse(init.body)).toMatchObject({ p_action: 'create_draft', p_song_id: null, p_personal_song_id: null })
  expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
  expect([...deps.values.keys()]).toEqual(['lvm.song-import.v1:"musician"'])
  expect([...deps.values.values()].join('')).not.toMatch(/access_token|refresh_token|password|Authorization/)
})

it('preserves pending IDs on permission rejection and after reopening', async () => {
  const repo = openSongImport('musician', () => true)
  await repo.prepare(rows())
  deps.request.mockResolvedValueOnce(Response.json({ message: 'Denied' }, { status: 403 }))
  await expect(repo.run()).rejects.toMatchObject({ status: 403 })
  expect((await repo.read())!.items[0].saved).toBe(false)
  await openSongImport('musician', () => true).run()
  expect(deps.request.mock.calls[0][1].body).toBe(deps.request.mock.calls[1][1].body)
})

it('rejects an inactive account and an unconfigured device backend', async () => {
  const repo = openSongImport('musician', () => true)
  await repo.prepare(rows())
  deps.user = 'another'
  await expect(repo.run()).rejects.toThrow('bulk.accountChanged')
  expect(deps.request).not.toHaveBeenCalled()
  deps.enabled = false
  expect(() => openSongImport('musician', () => true)).toThrow('bulk.unavailable')
})
