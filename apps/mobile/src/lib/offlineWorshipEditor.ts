import { packageKey, type PackageContent } from '@lavozmisionera/core/setlists/servicePackages'
import { parseArrangementSong } from '@lavozmisionera/core/setlists/arrangementVersions'
import type { createWorshipExchangeRepository, WorshipEntry } from '@lavozmisionera/core/setlists/worshipExchange'

type Repository = ReturnType<typeof createWorshipExchangeRepository>
export function offlineWorshipEditorReady(state: Awaited<ReturnType<Repository['read']>>) {
  return !!state.exchange?.canPrepare && !!state.draft && state.generation > 0
}

/** Uses the authenticated exchange for permissions/revisions, never the package itself. */
export async function prepareOfflineWorshipEditor(content: PackageContent, repo: Repository, uuid: () => string) {
  const { scope } = repo
  if (packageKey(content.manifest.scope) !== packageKey({ userId: scope.userId, churchId: scope.churchId, annexId: scope.annexId || '', serviceId: scope.serviceId })) throw new Error('Package editor scope mismatch')
  const previous = await repo.read()
  // Already initialized journals (including pending/conflicting work) are left intact.
  if (previous.exchange && previous.draft && (previous.generation || previous.pending || previous.draft.entries.length || previous.exchange.plan)) return previous
  const loaded = await repo.refresh()
  if (!loaded.exchange?.canPrepare) throw Object.assign(new Error('Worship preparation is not available'), { status: 403 })
  if (loaded.generation || loaded.pending || loaded.draft?.entries.length || loaded.exchange.plan) return loaded
  const entries: WorshipEntry[] = content.manifest.resources.filter(resource => resource.kind === 'SONG').map(resource => {
    const value = content.resources[resource.sha256] as { song?: { id: string; title: string; key: string; sections: unknown[] } }
    const song = value?.song
    if (!song) throw new Error('Missing downloaded song')
    const snapshot = parseArrangementSong({ songId: song.id, title: song.title, key: song.key, arrangement: song.sections.map((_, index) => index + 1), sections: song.sections })
    return { id: uuid(), song: { id: song.id, title: song.title, originalKey: song.key, chordpro_content: '' }, snapshot, toKey: null }
  })
  return repo.initializeOfflineEntries(entries, content.manifest.serviceRevision, content.manifest.service.setlist.id)
}
