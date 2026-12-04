import { expect, it, vi } from 'vitest'
import { createSongImport, previewSongImport } from '@lavozmisionera/core/songs/bulkImport'

const song = { title: 'Jesús vive', artist: 'José', default_key: 'G', tags: ['Adoración'], chordpro_content: '[G]Canción original de prueba para todos' }
const file = (value: unknown) => [{ name: 'songs.json', text: JSON.stringify(value) }]
function setup() {
  const values = new Map<string, string>()
  const storage = { getItem: async (key: string) => values.get(key) || null, setItem: vi.fn(async (key: string, raw: string) => { values.set(key, raw) }) }
  let n = 0, active = true
  const request = vi.fn(async (input: Record<string, unknown>) => ({ kind: 'personal', row: { id: (input.p_payload as { id: string }).id } }))
  const options = { accountId: 'musician', storage, uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, request, isActive: () => active }
  return { options, repo: createSongImport(options), request, storage, values, deactivate: () => { active = false } }
}

it('previews multiple rows, retains musical text and reports invalid rows and duplicate titles/content', () => {
  const rows = previewSongImport(file([song, { ...song, title: '' }, { ...song, title: 'Otra canción' }]), [{ title: 'JESUS VIVE' }])
  expect(rows[0].duplicates).toEqual(['JESUS VIVE'])
  expect(rows[0].form!.chordpro_content).toBe(song.chordpro_content)
  expect(rows[1].errors).toContain('title')
  expect(rows[2].duplicates).toEqual(['Jesús vive'])
})

it('reads ChordPro metadata and reports malformed JSON, unknown fields, missing lyrics and bounds', () => {
  const rows = previewSongImport([{ name: 'one.cho', text: '{title: Canto}\n{key: D}\n{tag: Original}\n[D]Hola' }, { name: 'bad.json', text: '{' }], [])
  expect(rows[0].form).toMatchObject({ title: 'Canto', default_key: 'D', tags: ['Original'], chordpro_content: '[D]Hola' })
  expect(rows[1].errors).toEqual(['file'])
  expect(previewSongImport(file({ ...song, owner_id: 'other' }), [])[0].errors).toEqual(['fields'])
  expect(previewSongImport(file({ ...song, chordpro_content: '' }), [])[0].errors).toContain('chordpro_content')
  expect(previewSongImport(file({ ...song, pptx_url: 'javascript:alert(1)' }), [])[0].errors).toContain('pptx_url')
  expect(previewSongImport(file({ ...song, youtube_id: 'https://youtu.be/abcdefghijk' }), [])[0].form!.youtube_id).toBe('abcdefghijk')
  expect(() => previewSongImport(file(Array(101).fill(song)), [])).toThrow('bulk.limits')
  expect(() => previewSongImport([{ name: 'big.cho', text: '😀'.repeat(500001) }], [])).toThrow('bulk.limits')
})

it('saves only selected rows as private drafts and never publishes or sends proposals', async () => {
  const { repo, request, storage } = setup()
  const rows = previewSongImport(file([song, { ...song, title: 'Segundo' }]), [])
  await repo.prepare([rows[1]])
  expect(request).not.toHaveBeenCalled()
  const batch = await repo.run()
  expect(batch.items).toHaveLength(1)
  expect(batch.items[0].saved).toBe(true)
  expect(request.mock.calls[0][0]).toMatchObject({ p_action: 'create_draft', p_song_id: null, p_personal_song_id: null, p_payload: { title: 'Segundo' } })
  expect(storage.setItem).toHaveBeenCalledTimes(2)
})

it('retries an uncertain response using the same operation and skips confirmed rows across reopening', async () => {
  const { repo, request, options } = setup()
  await repo.prepare(previewSongImport(file([song, { ...song, title: 'Segundo' }]), []))
  request.mockRejectedValueOnce(new Error('Connection lost after commit'))
  await expect(repo.run()).rejects.toThrow('Connection lost')
  const first = request.mock.calls[0][0]
  const reopened = createSongImport(options)
  await reopened.run()
  expect(request.mock.calls[1][0]).toEqual(first)
  expect(request).toHaveBeenCalledTimes(3)
  await reopened.run()
  expect(request).toHaveBeenCalledTimes(3)
})

it('keeps the pending operation when saving its acknowledgment fails and does not announce success', async () => {
  const { repo, storage, request } = setup()
  await repo.prepare(previewSongImport(file(song), []))
  storage.setItem.mockRejectedValueOnce(new Error('Disk full'))
  const onSaved = vi.fn()
  await expect(repo.run(onSaved)).rejects.toThrow('Disk full')
  expect(onSaved).not.toHaveBeenCalled()
  expect((await repo.read())!.items[0].saved).toBe(false)
  await repo.run()
  expect(request.mock.calls[1][0]).toEqual(request.mock.calls[0][0])
})

it('refuses replacement/clearing of unfinished imports and stops when the account changes', async () => {
  const { repo, deactivate, request } = setup()
  const rows = previewSongImport(file(song), [])
  await repo.prepare(rows)
  await expect(repo.prepare(rows)).rejects.toThrow('bulk.existingBatch')
  await expect(repo.clear()).rejects.toThrow('bulk.pendingBatch')
  deactivate()
  await expect(repo.run()).rejects.toThrow('bulk.accountChanged')
  expect(request).not.toHaveBeenCalled()
})

it('retains completed rows when a later row fails and prevents simultaneous runners', async () => {
  const { repo, options, request } = setup()
  await repo.prepare(previewSongImport(file([song, { ...song, title: 'Segundo' }]), []))
  let release!: () => void
  request.mockImplementationOnce(async input => {
    await new Promise<void>(resolve => { release = resolve })
    return { kind: 'personal', row: { id: (input.p_payload as { id: string }).id } }
  }).mockRejectedValueOnce(new Error('Denied'))
  const running = repo.run()
  await vi.waitFor(() => expect(release).toBeTypeOf('function'))
  await expect(createSongImport(options).run()).rejects.toThrow('bulk.busy')
  release()
  await expect(running).rejects.toThrow('Denied')
  expect((await repo.read())!.items.map(item => item.saved)).toEqual([true, false])
  await repo.run()
  expect((await repo.read())!.items.every(item => item.saved)).toBe(true)
  await repo.clear()
  expect(await repo.read()).toBeNull()
})
