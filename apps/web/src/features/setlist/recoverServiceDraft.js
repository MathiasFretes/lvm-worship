import { buildWorshipPlanFromSetlist, parseWorshipContext } from '@lavozmisionera/core/setlists/worshipPlan.js'
import { parseArrangementSong } from '@lavozmisionera/core/setlists/arrangementVersions'
import { serviceScope } from './serviceDrafts'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const failure = key => Object.assign(new Error(key), { recoveryKey: key })

/** Read-only recovery preview. Never touches the old editor's draft or operation. */
export function previewServiceDraft(storage, scope, key, context) {
  const previous = serviceScope(scope.userId, scope.churchId, scope.serviceId)
  parseWorshipContext(context)
  if (context.serviceId !== scope.serviceId || !key.startsWith(previous.prefix) || !uuid.test(key.slice(previous.prefix.length))) throw failure('recoveryInvalid')
  const raw = storage.getItem(key), metadataRaw = storage.getItem(`${key}:exchange`)
  if (!raw || raw.length > 1000000 || (metadataRaw?.length || 0) > 1000000) throw failure('recoveryInvalid')
  let draft, metadata
  try { draft = JSON.parse(raw); metadata = metadataRaw ? JSON.parse(metadataRaw) : {} } catch { throw failure('recoveryInvalid') }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw failure('recoveryInvalid')
  if (metadata.pending) throw failure('recoveryPending')
  const exchange = metadata.exchange
  if (exchange && (exchange.context?.serviceId !== scope.serviceId || (exchange.annexId && exchange.annexId !== scope.annexId))) throw failure('recoveryInvalid')
  if (!draft || typeof draft.name !== 'string' || !Array.isArray(draft.entries) || !draft.entries.length || draft.entries.length > 500) throw failure('recoveryInvalid')
  const items = draft.entries.map(entry => {
    if (entry?.notes !== undefined && entry.notes !== null && (typeof entry.notes !== 'string' || entry.notes.length > 10000)) throw failure('recoveryInvalid')
    if (!entry || typeof entry.songId !== 'string' || !entry.sourceSong || entry.sourceSong.id !== entry.songId || typeof entry.sourceSong.chordpro_content !== 'string' || (entry.toKey !== null && entry.toKey !== undefined && typeof entry.toKey !== 'string') || (entry.sectionOrderText !== undefined && typeof entry.sectionOrderText !== 'string') || entry.arrangement || entry.snapshot) throw failure('recoveryInvalid')
    return { songId: entry.songId, sourceSong: entry.sourceSong, toKey: entry.toKey || null, sectionOrderText: entry.sectionOrderText || '' }
  })
  let plan
  try { plan = buildWorshipPlanFromSetlist({ context, items, songs: items.map(item => item.sourceSong) }); plan.songs.forEach(parseArrangementSong) }
  catch { throw failure('recoveryInvalid') }
  if (JSON.stringify(plan).length > 200000) throw failure('recoveryInvalid')
  return { key, raw, metadataRaw, name: draft.name, songs: plan.songs, notes: draft.entries.map(entry => entry.notes ?? null) }
}

export function confirmServiceDraftPreview(storage, preview, scope, context) {
  const latest = previewServiceDraft(storage, scope, preview.key, context)
  if (latest.raw !== preview.raw || latest.metadataRaw !== preview.metadataRaw) throw failure('recoveryChanged')
  // Regenerate from storage: the UI's preview object is never an authority for content.
  return latest.songs.map((snapshot, index) => ({ id: crypto.randomUUID(), snapshot, notes: latest.notes[index],
    song: { id: snapshot.songId, title: snapshot.title, originalKey: snapshot.key, chordpro_content: '' }, toKey: snapshot.key,
  }))
}
