import { beforeEach, expect, it } from 'vitest'
import { previewServiceDraft, confirmServiceDraftPreview } from '../recoverServiceDraft'
import { serviceScope } from '../serviceDrafts'
const scope = { userId: 'user-a', churchId: '00000000-0000-4000-8000-000000000011', serviceId: 'culto/uno', annexId: '00000000-0000-4000-8000-000000000012' }
const context = { schemaVersion: '0.1', serviceId: scope.serviceId, title: 'Culto', startsAt: '2026-11-30T18:00:00-03:00', name: 'Repertorio actual', setlistId: 'set-a' }
const key = serviceScope(scope.userId, scope.churchId, scope.serviceId).prefix + '00000000-0000-4000-8000-000000000013'
const sourceSong = { id: 'source-a', title: 'Original QA', originalKey: 'G', chordpro_content: '{start_of_verse: Estrofa}\n[G/B]Cantamos 😀 juntos\n{end_of_verse}\n{start_of_chorus: Coro}\n[D]Con esperanza\n{end_of_chorus}' }
const original = { name: 'Mi borrador anterior', serviceDate: null, entries: [
  { songId: sourceSong.id, sourceSong, toKey: 'A', sectionOrderText: '2,1,2', notes: 'Entrar suave' },
  { songId: sourceSong.id, sourceSong, toKey: 'C', notes: 'Repetir al final' },
] }
beforeEach(() => { localStorage.clear(); localStorage.setItem(key, JSON.stringify(original)); localStorage.setItem(`${key}:exchange`, JSON.stringify({ exchange: { context } })) })

it('copies exact occurrences, section order, keys and notes while retaining source bytes and current context', () => {
  const raw = localStorage.getItem(key), metadata = localStorage.getItem(`${key}:exchange`)
  const preview = previewServiceDraft(localStorage, scope, key, context)
  expect(preview.songs.map(song => song.key)).toEqual(['A', 'C'])
  expect(preview.songs[0].arrangement).toEqual([2, 1, 2])
  const entries = confirmServiceDraftPreview(localStorage, preview, scope, context)
  expect(entries.map(entry => entry.notes)).toEqual(['Entrar suave', 'Repetir al final'])
  expect(new Set(entries.map(entry => entry.id)).size).toBe(2)
  expect(entries[0].snapshot.sections[1].lines[0].chords[0].symbol).toBe('A/C#')
  expect(entries[0].arrangement).toBeUndefined()
  expect(localStorage.getItem(key)).toBe(raw)
  expect(localStorage.getItem(`${key}:exchange`)).toBe(metadata)
})
it('refuses pending and corrupt metadata instead of copying an uncertain operation', () => {
  localStorage.setItem(`${key}:exchange`, JSON.stringify({ exchange: { context }, pending: { id: 'uncertain' } }))
  expect(() => previewServiceDraft(localStorage, scope, key, context)).toThrow('recoveryPending')
  localStorage.setItem(`${key}:exchange`, '{bad')
  expect(() => previewServiceDraft(localStorage, scope, key, context)).toThrow('recoveryInvalid')
})
it('never recovers another account, church, service or known annex', () => {
  for (const changed of [{ userId: 'user-b' }, { churchId: scope.annexId }, { serviceId: 'other' }]) expect(() => previewServiceDraft(localStorage, { ...scope, ...changed }, key, context)).toThrow()
  localStorage.setItem(`${key}:exchange`, JSON.stringify({ exchange: { context, annexId: scope.churchId } }))
  expect(() => previewServiceDraft(localStorage, scope, key, context)).toThrow('recoveryInvalid')
  expect(() => previewServiceDraft(localStorage, scope, `${key}:exchange`, context)).toThrow('recoveryInvalid')
})
it('requires embedded song content and refuses malformed musical input rather than fetching a changed catalog version', () => {
  for (const entry of [{ ...original.entries[0], sourceSong: null }, { ...original.entries[0], sectionOrderText: '9' }, { ...original.entries[0], notes: {} }]) {
    localStorage.setItem(key, JSON.stringify({ ...original, entries: [entry] }))
    expect(() => previewServiceDraft(localStorage, scope, key, context)).toThrow('recoveryInvalid')
  }
})
it('re-reads and rejects sources or pending metadata that changed after preview', () => {
  const preview = previewServiceDraft(localStorage, scope, key, context)
  localStorage.setItem(key, JSON.stringify({ ...original, name: 'Cambio posterior' }))
  expect(() => confirmServiceDraftPreview(localStorage, preview, scope, context)).toThrow('recoveryChanged')
  localStorage.setItem(key, preview.raw)
  localStorage.setItem(`${key}:exchange`, JSON.stringify({ pending: { id: 'new-operation' } }))
  expect(() => confirmServiceDraftPreview(localStorage, preview, scope, context)).toThrow('recoveryPending')
})
it('does not trust modified in-memory preview content', () => {
  const preview = previewServiceDraft(localStorage, scope, key, context)
  preview.songs[0].title = 'Injected'; preview.notes[0] = 'Injected'
  const entries = confirmServiceDraftPreview(localStorage, preview, scope, context)
  expect(entries[0].snapshot.title).toBe('Original QA')
  expect(entries[0].notes).toBe('Entrar suave')
})
