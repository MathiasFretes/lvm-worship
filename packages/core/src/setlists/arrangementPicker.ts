import { parseSelectedArrangement, selectArrangementVersion, type ArrangementScope, type ArrangementVersion } from './arrangementVersions'
import type { WorshipEntry } from './worshipExchange'

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function arrangementCatalogGenres(rows: ArrangementVersion[]): string[] {
  const genres = new Map<string, string>()
  for (const row of rows) {
    const label = row.document.genre.trim()
    const key = normalize(label)
    if (key && !genres.has(key)) genres.set(key, label)
  }
  return [...genres.values()].sort((a, b) => normalize(a).localeCompare(normalize(b)))
}

export function filterArrangementCatalog(rows: ArrangementVersion[], query: string, preparation = '', genre = '') {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
  return rows.filter(row => (!preparation || row.document.preparation === preparation) &&
    (!genre || normalize(row.document.genre.trim()) === normalize(genre.trim())) && terms.every(term =>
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
