import { describe, expect, it, vi } from 'vitest'
import { arrangementScope, arrangementSelectionCommand, arrangementSongInKey, createArrangementCatalog, parseArrangementSong, parseArrangementVersion, parseSelectedArrangement, selectArrangementVersion, transposeArrangementChord } from '@lavozmisionera/core/setlists/arrangementVersions'
import { arrangementCatalogGenres, arrangementVersionEntry, filterArrangementCatalog } from '@lavozmisionera/core/setlists/arrangementPicker'

const scope = { userId: 'musician-a', churchId: '00000000-0000-4000-9400-000000000010', annexId: '00000000-0000-4000-9400-000000000011' }
const id = '00000000-0000-4000-9400-000000000030', songId = '00000000-0000-4000-9400-000000000020'
const record = { id, sourceSongId: songId, revision: 1, document: { name: 'Acústico', genre: 'Adoración', preparation: 'new', links: [{ label: 'Original', url: 'https://example.invalid/original' }], song: { songId, title: 'Original QA', key: 'G', arrangement: [2, 2, 1], sections: [1, 2, 3].map(n => ({ kind: 'verse', label: `Estrofa ${n}`, lines: [{ text: '😀 [texto literal] Cantamos', chords: [{ symbol: 'G/B', index: 3 }, { symbol: 'D/F#', index: 19 }] }] })) } } }
const jsonResponse = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })

it('combines arrangement search, exact genre and preparation without changing snapshots', () => {
  const row = parseArrangementVersion(record, scope)
  const other = structuredClone(row)
  other.id = '00000000-0000-4000-9400-000000000031'
  other.document.preparation = 'rehearsed'
  other.document.genre = 'Alabanza'
  const before = JSON.stringify([row, other])
  expect(filterArrangementCatalog([row, other], 'original acustico', 'new', ' adoracion ')).toEqual([row])
  expect(filterArrangementCatalog([row, other], '', 'rehearsed', 'Alabanza')).toEqual([other])
  expect(filterArrangementCatalog([row, other], '', 'new', 'Alabanza')).toEqual([])
  expect(filterArrangementCatalog([row, other], '', '', 'ador')).toEqual([])
  expect(filterArrangementCatalog([row, other], '')).toEqual([row, other])
  expect(JSON.stringify([row, other])).toBe(before)
})

it('offers sorted, non-empty genres without accent/case duplicates', () => {
  const row = parseArrangementVersion(record, scope)
  const rows = [' Adoración ', 'ADORACION', '', 'Alabanza'].map(genre => ({ ...row, document: { ...row.document, genre } }))
  expect(arrangementCatalogGenres(rows)).toEqual(['Adoración', 'Alabanza'])
})
describe('exact arrangement version selection', () => {
  it('copies the chosen immutable version instead of following a mutable catalog row', () => {
    const row = structuredClone(record), selected = selectArrangementVersion(row, scope)
    row.revision = 2; row.document.name = 'Nueva'; row.document.song.sections[0].lines[0].text = 'Changed'
    expect(selected.revision).toBe(1); expect(selected.name).toBe('Acústico')
    expect(selected.snapshot.sections[0].lines[0].text).toBe('😀 [texto literal] Cantamos')
    expect(selected.snapshot.arrangement).toEqual([2, 2, 1])
    expect(parseSelectedArrangement(JSON.parse(JSON.stringify(selected)))).toEqual(selected)
  })
  it('retains independent keys and source snapshots for repeated occurrences', () => {
    const selected = selectArrangementVersion(record, scope)
    const first = arrangementSongInKey(selected.snapshot, 'G'), second = arrangementSongInKey(selected.snapshot, 'A')
    expect(first.sections[0].lines[0].chords[0].symbol).toBe('G/B')
    expect(second.sections[0].lines[0].chords.map(chord => chord.symbol)).toEqual(['A/C#', 'E/G#'])
    expect(second.sections[0].lines[0].text).toBe('😀 [texto literal] Cantamos')
    second.sections[0].lines[0].text = 'Different local occurrence'
    expect(first.sections[0].lines[0].text).toBe('😀 [texto literal] Cantamos')
    expect(selected.snapshot.key).toBe('G')
  })
  it.each([
    ['Bb/D', 2, false, 'C/E'], ['C6/9', 2, false, 'D6/9'], ['C6/9/E', 2, false, 'D6/9/F#'],
    ['F#m7/A', 1, true, 'Gm7/Bb'], ['N.C.', 2, false, 'N.C.'], ['A Dios cantamos', 2, false, 'A Dios cantamos'],
  ])('matches the canonical Service spelling for %s', (symbol, steps, flats, expected) => {
    expect(transposeArrangementChord(symbol as string, steps as number, flats as boolean)).toBe(expected)
  })
  it('matches PostgreSQL line limits in codepoints while retaining UTF16 chord offsets', () => {
    const song = structuredClone(record.document.song)
    const line = song.sections[0].lines[0]
    line.chords = []
    for (const text of ['x'.repeat(5000), '😀'.repeat(5000), 'x'.repeat(5000) + ' ']) {
      line.text = text
      expect(() => parseArrangementSong(song)).not.toThrow()
    }
    for (const text of ['x'.repeat(5001), 'x'.repeat(5000) + '\t', '😀'.repeat(5000) + 'x']) {
      line.text = text
      expect(() => parseArrangementSong(song)).toThrow()
    }
  })
  it('requires an explicit version and valid key without changing major/minor mode', () => {
    expect(() => arrangementSongInKey(record.document.song, 'Am')).toThrow('mode')
    expect(() => arrangementSongInKey(record.document.song, 'unknown')).toThrow('mode')
    expect(() => parseArrangementVersion({ ...record, revision: 0 }, scope)).toThrow()
    expect(() => parseArrangementVersion({ ...record, annexId: 'other' }, scope)).toThrow()
    expect(() => parseArrangementVersion({ ...record, sourceSongId: id }, scope)).toThrow()
    expect(() => parseArrangementVersion({ ...record, document: { ...record.document, preparation: ['new'] } }, scope)).toThrow()
    expect(() => arrangementScope({ ...scope, userId: '' })).toThrow()
  })
  it('rejects malformed offsets, links and snapshots without mutating the saved copy', () => {
    const row = structuredClone(record); row.document.song.sections[0].lines[0].chords[0].index = 1
    expect(() => parseArrangementVersion(row, scope)).toThrow()
    row.document.song.sections[0].lines[0].chords[0].index = 999
    expect(() => parseArrangementSong(row.document.song)).toThrow()
    row.document.links[0].url = 'javascript:alert(1)'
    expect(() => parseArrangementVersion(row, scope)).toThrow()
    expect(() => parseSelectedArrangement({ ...selectArrangementVersion(record, scope), token: 'must-not-persist' })).toThrow()
  })
  it('constructs a recoverable command with caller-supplied UUID and exact version numbers', () => {
    const selected = selectArrangementVersion(record, scope)
    const input = { scope, serviceId: 'culto/uno', operationId: '00000000-0000-4000-9400-000000000099', revision: 0, serviceRevision: 4, selections: [{ version: selected, key: 'G' }, { version: selected, key: 'A' }] }
    const command = arrangementSelectionCommand(input), restored = arrangementSelectionCommand(JSON.parse(JSON.stringify(input)))
    expect(restored).toEqual(command)
    expect(new Headers(command.init.headers).get('X-LVM-Account')).toBe('musician-a')
    expect(JSON.parse(String(command.init.body))).toMatchObject({ p_service_id: 'culto/uno', p_operation_id: input.operationId, p_selections: [{ arrangementId: id, revision: 1, key: 'G' }, { arrangementId: id, revision: 1, key: 'A' }] })
    expect(command.expectedSongs[1].sections[0].lines[0].chords[0].symbol).toBe('A/C#')
    expect(() => arrangementSelectionCommand({ ...input, scope: { ...scope, annexId: id } })).toThrow()
  })
  it('scopes real catalog requests and rejects late responses after an account switch', async () => {
    let active = true
    const request = vi.fn(async () => jsonResponse([record]))
    const repo = createArrangementCatalog({ scope, request, isActive: () => active })
    expect(await repo.list()).toEqual([parseArrangementVersion(record, scope)])
    const [path, init] = request.mock.calls[0] as unknown as [string, RequestInit]
    expect(path).toBe('/api/data/rpc/list_song_arrangements')
    expect(init.cache).toBe('no-store')
    expect(JSON.parse(String(init.body))).toEqual({ p_church_id: scope.churchId, p_annex_id: scope.annexId })
    request.mockImplementationOnce(async () => { active = false; return jsonResponse([record]) })
    await expect(repo.versions(id)).rejects.toThrow('scope')
  })
  it('preserves mixed occurrence order without assigning arrangement provenance to plain songs', () => {
    const selected = selectArrangementVersion(record, scope)
    const plain = { ...structuredClone(record.document.song), songId: 'legacy-song', title: 'Canción sin versión' }
    const input = { scope, serviceId: 'culto/uno', operationId: '00000000-0000-4000-9400-000000000099', revision: 0, serviceRevision: 4,
      selections: [{ version: selected, key: 'G' }, { song: plain, key: 'A' }, { version: selected, key: 'A' }] }
    const command = arrangementSelectionCommand(input)
    expect(arrangementSelectionCommand(JSON.parse(JSON.stringify(input)))).toEqual(command)
    const rows = JSON.parse(String(command.init.body)).p_selections
    expect(rows.map((row: Record<string, unknown>) => Object.keys(row))).toEqual([['arrangementId', 'revision', 'key'], ['song'], ['arrangementId', 'revision', 'key']])
    expect(command.expectedSongs.map(song => [song.songId, song.key])).toEqual([[songId, 'G'], ['legacy-song', 'A'], [songId, 'A']])
    expect(rows[1].song.sections[0].lines[0]).toMatchObject({ text: '😀 [texto literal] Cantamos', chords: [{ symbol: 'A/C#', index: 3 }, { symbol: 'E/G#', index: 19 }] })
    expect(plain.key).toBe('G')
    expect(() => arrangementSelectionCommand({ ...input, selections: [{ version: selected, song: plain, key: 'A' }] })).toThrow()
  })
  it('preserves permission/revision errors for the host rather than treating them as an empty catalog', async () => {
    const repo = createArrangementCatalog({ scope, request: async () => jsonResponse({}, 403), isActive: () => true })
    await expect(repo.list()).rejects.toMatchObject({ status: 403 })
    const invalid = createArrangementCatalog({ scope, request: async () => jsonResponse([{ ...record, churchId: id }]), isActive: () => true })
    await expect(invalid.list()).rejects.toThrow('Invalid')
  })
  it('checks the service binding before showing versions from the annex in a preparation link', async () => {
    const request = vi.fn(async (path: string) => path.endsWith('get_service_offline_settings')
      ? jsonResponse({ church_id: scope.churchId, service_id: 'culto/uno', annex_id: scope.annexId }) : jsonResponse([record]))
    const repo = createArrangementCatalog({ scope, serviceId: 'culto/uno', request, isActive: () => true })
    expect(await repo.list()).toHaveLength(1)
    expect(request.mock.calls.map(call => call[0])).toEqual(['/api/data/rpc/get_service_offline_settings', '/api/data/rpc/list_song_arrangements'])
    request.mockImplementationOnce(async () => jsonResponse({ church_id: scope.churchId, service_id: 'culto/uno', annex_id: id }))
    await expect(repo.versions(id)).rejects.toMatchObject({ status: 409 })
    expect(request).toHaveBeenCalledTimes(3)
  })
  it('does not browse an annex after permission revocation or an account switch during the binding check', async () => {
    const request = vi.fn(async () => jsonResponse({}, 403))
    const denied = createArrangementCatalog({ scope, serviceId: 'culto/uno', request, isActive: () => true })
    await expect(denied.list()).rejects.toMatchObject({ status: 403 })
    expect(request).toHaveBeenCalledTimes(1)
    let active = true
    request.mockImplementationOnce(async () => { active = false; return jsonResponse({ church_id: scope.churchId, service_id: 'culto/uno', annex_id: scope.annexId }) })
    const switched = createArrangementCatalog({ scope, serviceId: 'culto/uno', request, isActive: () => active })
    await expect(switched.list()).rejects.toThrow('scope')
    expect(request).toHaveBeenCalledTimes(2)
  })
  it('builds independent occurrences of an explicitly chosen version and searches without accent sensitivity', () => {
    const row = parseArrangementVersion(record, scope)
    const first = arrangementVersionEntry(row, scope, id), second = arrangementVersionEntry(row, scope, songId)
    row.document.song.sections[0].lines[0].text = 'Changed catalog'
    expect(first.arrangement!.snapshot.sections[0].lines[0].text).toBe('😀 [texto literal] Cantamos')
    expect(first.id).not.toBe(second.id)
    expect(filterArrangementCatalog([row], 'acustico adoracion')).toEqual([row])
    expect(filterArrangementCatalog([row], 'acustico', 'rehearsed')).toEqual([])
    expect(filterArrangementCatalog([row], 'missing')).toEqual([])
    expect(() => arrangementVersionEntry(row, scope, 'invalid')).toThrow('occurrence')
  })
})
