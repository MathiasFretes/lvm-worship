import { stepsBetween, transposeSym } from '../chordpro/index.js'

export type ArrangementScope = { userId: string; churchId: string; annexId: string }
export type ArrangementSong = {
  songId: string; title: string; key: string; arrangement: number[]
  sections: { kind: string; label: string; lines: { text: string; chords: { symbol: string; index: number }[] }[] }[]
}
export type ArrangementVersion = {
  id: string; sourceSongId: string; revision: number
  document: { name: string; genre: string; preparation: 'new' | 'rehearsed' | 'assembled'; links: { label: string; url: string }[]; song: ArrangementSong }
}
export type SelectedArrangement = {
  churchId: string; annexId: string; id: string; revision: number; name: string; snapshot: ArrangementSong
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const keyPattern = /^(C|C#|Db|D|D#|Eb|E|F|F#|Gb|G|G#|Ab|A|A#|Bb|B)m?$/
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const invalid = (): never => { throw new Error('Invalid arrangement version') }
function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid()
  if (Object.keys(value).length !== keys.length || !keys.every(key => Object.prototype.hasOwnProperty.call(value, key))) return invalid()
  return value as Record<string, unknown>
}
function text(value: unknown, max: number, empty = false): value is string {
  return typeof value === 'string' && value.length <= max && (empty || !!value.trim())
}
function integer(value: unknown, minimum = 1): value is number {
  return Number.isSafeInteger(value) && (value as number) >= minimum
}
export function arrangementScope(value: ArrangementScope): ArrangementScope {
  if (!text(value?.userId, 200) || !uuid.test(value.churchId) || !uuid.test(value.annexId)) return invalid()
  return { userId: value.userId, churchId: value.churchId, annexId: value.annexId }
}
/** A structured snapshot avoids round-tripping literal lyrics through ChordPro. */
export function parseArrangementSong(value: unknown): ArrangementSong {
  const song = object(value, ['songId', 'title', 'key', 'arrangement', 'sections'])
  if (!text(song.songId, 200) || !text(song.title, 300) || typeof song.key !== 'string' || !keyPattern.test(song.key) || !Array.isArray(song.arrangement) || !Array.isArray(song.sections) || song.sections.length < 1 || song.sections.length > 200 || song.arrangement.length !== song.sections.length || song.arrangement.some(n => !integer(n) || n > 999999)) return invalid()
  for (const rawSection of song.sections) {
    const section = object(rawSection, ['kind', 'label', 'lines'])
    if (!text(section.kind, 80) || !text(section.label, 160) || !Array.isArray(section.lines) || !section.lines.length || section.lines.length > 1000) return invalid()
    for (const rawLine of section.lines) {
      const line = object(rawLine, ['text', 'chords'])
      if (!text(line.text, 10000) || Array.from(line.text.replace(/^ +| +$/g, '')).length > 5000 || !Array.isArray(line.chords) || line.chords.length > 200) return invalid()
      for (const rawChord of line.chords) {
        const chord = object(rawChord, ['symbol', 'index'])
        if (!text(chord.symbol, 80) || !integer(chord.index, 0) || chord.index > line.text.length) return invalid()
        const offset = chord.index
        if (offset > 0 && offset < line.text.length && /[\uD800-\uDBFF]/.test(line.text[offset - 1]) && /[\uDC00-\uDFFF]/.test(line.text[offset])) return invalid()
      }
    }
  }
  if (JSON.stringify(value).length > 200000) return invalid()
  return clone(value as ArrangementSong)
}
export function parseArrangementVersion(value: unknown, scope: ArrangementScope): ArrangementVersion {
  arrangementScope(scope)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid()
  const row = value as Record<string, unknown>
  if ((row.churchId !== undefined && row.churchId !== scope.churchId) || (row.annexId !== undefined && row.annexId !== scope.annexId) || typeof row.id !== 'string' || !uuid.test(row.id) || typeof row.sourceSongId !== 'string' || !uuid.test(row.sourceSongId) || !integer(row.revision)) return invalid()
  const document = object(row.document, ['name', 'genre', 'preparation', 'links', 'song'])
  if (!text(document.name, 160) || !text(document.genre, 100, true) || typeof document.preparation !== 'string' || !['new', 'rehearsed', 'assembled'].includes(document.preparation) || !Array.isArray(document.links) || document.links.length > 20) return invalid()
  for (const raw of document.links) {
    const link = object(raw, ['label', 'url'])
    if (!text(link.label, 120) || !text(link.url, 2000) || !/^https:\/\/[a-z0-9][^\s]+$/i.test(link.url)) return invalid()
  }
  const song = parseArrangementSong(document.song)
  if (song.songId !== row.sourceSongId) return invalid()
  return { id: row.id, sourceSongId: row.sourceSongId, revision: row.revision, document: { ...clone(document), song } as ArrangementVersion['document'] }
}
export function selectArrangementVersion(value: unknown, scope: ArrangementScope): SelectedArrangement {
  const version = parseArrangementVersion(value, scope)
  return { churchId: scope.churchId, annexId: scope.annexId, id: version.id, revision: version.revision, name: version.document.name, snapshot: version.document.song }
}
export function parseSelectedArrangement(value: unknown): SelectedArrangement {
  const selected = object(value, ['churchId', 'annexId', 'id', 'revision', 'name', 'snapshot'])
  if (typeof selected.churchId !== 'string' || !uuid.test(selected.churchId) || typeof selected.annexId !== 'string' || !uuid.test(selected.annexId) || typeof selected.id !== 'string' || !uuid.test(selected.id) || !integer(selected.revision) || !text(selected.name, 160)) return invalid()
  return { ...clone(selected), snapshot: parseArrangementSong(selected.snapshot) } as SelectedArrangement
}
const chordPattern = /^([A-G])([#b]?)((?:(?:maj|min|dim|aug|sus|add|m|M|ø|°|\+|-)|[0-9#b(),]|6\/9)*)(?:\/([A-G])([#b]?))?$/
/** Same canonical spelling as the Service version resolver, including 6/9 vs bass. */
export function transposeArrangementChord(symbol: string, steps: number, flats: boolean): string {
  if (steps === 0) return symbol
  const chord = chordPattern.exec(symbol)
  if (!chord) return symbol
  return transposeSym(chord[1] + chord[2], steps, flats) + chord[3] + (chord[4] ? '/' + transposeSym(chord[4] + chord[5], steps, flats) : '')
}
export function arrangementSongInKey(value: unknown, target?: string | null): ArrangementSong {
  const song = parseArrangementSong(value)
  const key = target || song.key
  if (!keyPattern.test(key) || key.endsWith('m') !== song.key.endsWith('m')) throw new Error('Arrangement transposition must preserve major/minor mode')
  const steps = stepsBetween(song.key, key)
  return { ...song, key, sections: song.sections.map(section => ({ ...section, lines: section.lines.map(line => ({ ...line, chords: line.chords.map(chord => ({ ...chord, symbol: transposeArrangementChord(chord.symbol, steps, key.includes('b')) })) })) })) }
}

/** Read-only catalog transport. Selected snapshots live in the existing draft journal. */
export function createArrangementCatalog(options: { scope: ArrangementScope; serviceId?: string; request(path: string, init: RequestInit): Promise<Response>; isActive(): boolean }) {
  const scope = Object.freeze(arrangementScope(options.scope))
  if (options.serviceId !== undefined && !text(options.serviceId, 200)) return invalid()
  const active = () => { if (!options.isActive()) throw new Error('Arrangement scope is no longer active') }
  async function checkService() {
    if (!options.serviceId) return
    const response = await options.request('/api/data/rpc/get_service_offline_settings', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-LVM-Account': scope.userId },
      body: JSON.stringify({ p_church_id: scope.churchId, p_service_id: options.serviceId }),
    })
    const binding = await response.json()
    active()
    if (!response.ok) throw Object.assign(new Error('Service annex is unavailable'), { status: response.status })
    if (!binding || binding.church_id !== scope.churchId || binding.service_id !== options.serviceId || binding.annex_id !== scope.annexId) throw Object.assign(new Error('Service annex changed'), { status: 409 })
  }
  async function load(name: string, id?: string) {
    active()
    if (id !== undefined && !uuid.test(id)) return invalid()
    await checkService()
    active()
    const response = await options.request(`/api/data/rpc/${name}`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-LVM-Account': scope.userId }, body: JSON.stringify({ p_church_id: scope.churchId, p_annex_id: scope.annexId, ...(id ? { p_arrangement_id: id } : {}) }) })
    active()
    if (!response.ok) throw Object.assign(new Error('Arrangement catalog is unavailable'), { status: response.status })
    const data: unknown = await response.json()
    active()
    if (!Array.isArray(data)) return invalid()
    return data.map(row => parseArrangementVersion(row, scope))
  }
  return { scope, list: () => load('list_song_arrangements'), versions: (id: string) => load('get_song_arrangement_versions', id) }
}

/** Pure command construction; the host must persist this command in its journal
 * before sending. It never creates another queue or chooses a newer version. */
export function arrangementSelectionCommand(input: {
  scope: ArrangementScope; serviceId: string; operationId: string; revision: number; serviceRevision: number
  selections: ({ version: SelectedArrangement; key: string | null } | { song: ArrangementSong; key: string | null })[]
}) {
  const scope = arrangementScope(input.scope)
  if (!text(input.serviceId, 200) || !uuid.test(input.operationId) || !integer(input.revision, 0) || !integer(input.serviceRevision) || !Array.isArray(input.selections) || !input.selections.length || input.selections.length > 500) return invalid()
  const expectedSongs: ArrangementSong[] = []
  const selections = input.selections.map(selection => {
    if ('song' in selection) {
      object(selection, ['song', 'key'])
      const song = arrangementSongInKey(selection.song, selection.key)
      expectedSongs.push(song)
      return { song }
    }
    object(selection, ['version', 'key'])
    const version = parseSelectedArrangement(selection.version)
    if (version.churchId !== scope.churchId || version.annexId !== scope.annexId) return invalid()
    const song = arrangementSongInKey(version.snapshot, selection.key)
    expectedSongs.push(song)
    return { arrangementId: version.id, revision: version.revision, key: song.key }
  })
  if (JSON.stringify(expectedSongs).length > 200000) throw new Error('Arrangement proposal is too large')
  return {
    path: '/api/data/rpc/save_worship_arrangements',
    init: {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-LVM-Account': scope.userId },
      body: JSON.stringify({ p_church_id: scope.churchId, p_service_id: input.serviceId, p_selections: selections, p_expected_revision: input.revision, p_service_revision: input.serviceRevision, p_operation_id: input.operationId }),
    } as RequestInit,
    expectedSongs,
  }
}
