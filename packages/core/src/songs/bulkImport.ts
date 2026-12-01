import { BLANK_SONG_FORM, formToSongRow, normalizeYoutubeInput, validateSongForm, type SongForm } from './songAuthoring'
import { normalizeSongQuery, plainSongLyrics } from './search'

export type ImportRow = { number: number; name: string; form: SongForm | null; errors: string[]; duplicates: string[] }
type Candidate = { id?: string; title: string; artist?: string | null; authors?: readonly string[]; chordpro_content?: string | null }
type FileInput = { name: string; text: string }
export type ImportItem = { row: ImportRow; operationId: string; draftId: string; saved: boolean }
export type ImportBatch = { version: 1; accountId: string; items: ImportItem[] }
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const importing = new Set<string>()

function chordPro(text: string) {
  const row: Record<string, unknown> = { chordpro_content: '' }
  const body: string[] = []
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const match = line.trim().match(/^\{(title|artist|composer|key|tags?):\s*(.*?)\}$/i)
    if (!match) { body.push(line); continue }
    const name = match[1].toLowerCase(), value = match[2].trim()
    if (name === 'title') row.title = value
    else if (name === 'key') row.default_key = value
    else if (name.startsWith('tag')) row.tags = [...(row.tags as string[] || []), ...value.split(',').map(tag => tag.trim()).filter(Boolean)]
    else row.artist = value
  }
  row.chordpro_content = body.join('\n').trim()
  return row
}

function validate(value: unknown): { form: SongForm | null; errors: string[] } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { form: null, errors: ['row'] }
  const raw = value as Record<string, unknown>
  if (Object.keys(raw).some(key => !Object.hasOwn(BLANK_SONG_FORM, key))) return { form: null, errors: ['fields'] }
  for (const [key, field] of Object.entries(raw)) {
    if (key === 'tags') { if (!Array.isArray(field) || field.length > 50 || field.some(tag => typeof tag !== 'string' || tag.length > 100)) return { form: null, errors: ['tags'] } }
    else if (key === 'tempo') { if (field !== null && typeof field !== 'number' && field !== '') return { form: null, errors: ['tempo'] } }
    else if (typeof field !== 'string') return { form: null, errors: [key] }
  }
  const form = { ...BLANK_SONG_FORM, tags: [], ...raw } as SongForm
  const errors = Object.keys(validateSongForm(form))
  if (form.title.length > 300 || form.artist.length > 300) errors.push('length')
  if (form.pptx_url && !/^(https:\/\/[^\s]+|\/[^/\s][^\s]*)$/.test(form.pptx_url)) errors.push('pptx_url')
  if (!/^(C|C#|Db|D|D#|Eb|E|F|F#|Gb|G|G#|Ab|A|A#|Bb|B)m?$/.test(form.default_key)) errors.push('default_key')
  if (form.chordpro_content.length > 100000 || !plainSongLyrics(form.chordpro_content).trim()) errors.push('chordpro_content')
  return { form: errors.length ? null : { ...form, youtube_id: normalizeYoutubeInput(form.youtube_id).id }, errors: [...new Set(errors)] }
}

/** Pure preview; candidates must already be scoped by the authenticated client. */
export function previewSongImport(files: FileInput[], catalog: readonly Candidate[]): ImportRow[] {
  if (!files.length || files.length > 100 || files.reduce((sum, file) => sum + new TextEncoder().encode(file.text).length, 0) > 2000000) throw new Error('bulk.limits')
  const rows: ImportRow[] = [], previous: Candidate[] = [...catalog]
  for (const file of files) {
    let values: unknown[]
    try {
      const raw = /\.json$/i.test(file.name) ? JSON.parse(file.text.replace(/^\uFEFF/, '')) : chordPro(file.text)
      values = Array.isArray(raw) ? raw : [raw]
    } catch {
      if (rows.length >= 100) throw new Error('bulk.limits')
      rows.push({ number: rows.length + 1, name: file.name, form: null, errors: ['file'], duplicates: [] }); continue
    }
    if (rows.length + values.length > 100) throw new Error('bulk.limits')
    for (const value of values) {
      const parsed = validate(value)
      const duplicates: string[] = []
      if (parsed.form) {
        const title = normalizeSongQuery(parsed.form.title), lyrics = normalizeSongQuery(plainSongLyrics(parsed.form.chordpro_content))
        for (const candidate of previous) {
          if (normalizeSongQuery(candidate.title) === title || (lyrics.length > 20 && candidate.chordpro_content && normalizeSongQuery(plainSongLyrics(candidate.chordpro_content)) === lyrics)) duplicates.push(candidate.title)
        }
        previous.push(parsed.form)
      }
      rows.push({ number: rows.length + 1, name: file.name, ...parsed, duplicates: [...new Set(duplicates)] })
    }
  }
  return rows
}

/** One durable batch per account. Explicit execution only; no background sends. */
export function createSongImport(options: {
  accountId: string; storage: { getItem(key: string): Promise<string | null>; setItem(key: string, raw: string): Promise<void> }
  isActive(): boolean; uuid(): string; request(input: Record<string, unknown>): Promise<{ kind: string; row?: { id: string } }>
  runExclusive?<T>(key: string, run: () => Promise<T>): Promise<T>
}) {
  const key = `lvm.song-import.v1:${JSON.stringify(options.accountId)}`
  let running = false
  async function exclusive<T>(action: () => Promise<T>) {
    if (running || importing.has(key)) throw new Error('bulk.busy')
    importing.add(key); running = true
    try { return options.runExclusive ? await options.runExclusive(key, action) : await action() }
    finally { importing.delete(key); running = false }
  }
  const active = () => { if (!options.isActive()) throw new Error('bulk.accountChanged') }
  async function read(): Promise<ImportBatch | null> {
    active()
    const raw = await options.storage.getItem(key)
    active()
    if (!raw) return null
    if (raw.length > 3000000) throw new Error('bulk.invalidJournal')
    const batch = JSON.parse(raw) as ImportBatch
    if (batch.version !== 1 || batch.accountId !== options.accountId || !Array.isArray(batch.items) || !batch.items.length || batch.items.length > 100) throw new Error('bulk.invalidJournal')
    const ids = new Set<string>()
    for (const item of batch.items) {
      if (!uuidPattern.test(item.operationId) || !uuidPattern.test(item.draftId) || ids.has(item.operationId) || ids.has(item.draftId) || typeof item.saved !== 'boolean' || !item.row || !item.row.form || validate(item.row.form).errors.length) throw new Error('bulk.invalidJournal')
      ids.add(item.operationId); ids.add(item.draftId)
    }
    return batch
  }
  async function persist(batch: ImportBatch) { active(); await options.storage.setItem(key, JSON.stringify(batch)); active() }
  async function prepare(rows: ImportRow[]): Promise<ImportBatch> {
    return exclusive(async () => {
      if (await read()) throw new Error('bulk.existingBatch')
      if (!rows.length || rows.length > 100 || rows.some(row => !row.form || validate(row.form).errors.length)) throw new Error('bulk.invalidSelection')
      const batch: ImportBatch = { version: 1, accountId: options.accountId, items: rows.map(row => ({ row: clone(row), operationId: options.uuid(), draftId: options.uuid(), saved: false })) }
      await persist(batch)
      return clone(batch)
    })
  }
  async function run(onSaved: (batch: ImportBatch) => void = () => {}) {
    return exclusive(async () => {
      const batch = await read()
      if (!batch) throw new Error('bulk.invalidJournal')
      for (const item of batch.items) {
        if (item.saved) continue
        active()
        const result = await options.request({ p_operation_id: item.operationId, p_action: 'create_draft', p_song_id: null, p_personal_song_id: null, p_expected_updated_at: null,
          p_payload: { ...formToSongRow(item.row.form!), id: item.draftId } })
        active()
        if (result.kind !== 'personal' || result.row?.id !== item.draftId) throw new Error('bulk.invalidResponse')
        item.saved = true
        await persist(batch)
        onSaved(clone(batch))
      }
      return clone(batch)
    })
  }
  async function clear() {
    return exclusive(async () => {
    const batch = await read()
    if (batch?.items.some(item => !item.saved)) throw new Error('bulk.pendingBatch')
    active(); await options.storage.setItem(key, ''); active()
    })
  }
  async function discard() {
    return exclusive(async () => { active(); await options.storage.setItem(key, ''); active() })
  }
  return { read, prepare, run, clear, discard }
}
