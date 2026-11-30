import { parseSelectedArrangement, selectArrangementVersion, type ArrangementScope, type ArrangementVersion } from './arrangementVersions'
import type { WorshipEntry } from './worshipExchange'

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function filterArrangementCatalog(rows: ArrangementVersion[], query: string, preparation = '') {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
  return rows.filter(row => (!preparation || row.document.preparation === preparation) && terms.every(term =>
    normalize([row.document.name, row.document.song.title, row.document.genre].join(' ')).includes(term)))
}

/** One occurrence pins a copy of the explicitly chosen version, never a mutable catalog row. */
export function arrangementVersionEntry(value: ArrangementVersion, scope: ArrangementScope, id: string): WorshipEntry {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) throw new Error('Invalid occurrence ID')
  const arrangement = parseSelectedArrangement(selectArrangementVersion(value, scope))
  return { id, arrangement, toKey: null, song: {
    id: arrangement.snapshot.songId, title: arrangement.snapshot.title, originalKey: arrangement.snapshot.key, chordpro_content: '',
  } }
}
