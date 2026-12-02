import AsyncStorage from '@react-native-async-storage/async-storage'
import { createWorshipExchangeRepository, type WorshipScope } from '@lavozmisionera/core/setlists/worshipExchange'
import { getCurrentUserSnapshot } from './currentUser'
import { deviceApiRequest, usesVpsBackend } from './supabase'
import { uuidv4 } from './uuid'
import { createArrangementCatalog } from '@lavozmisionera/core/setlists/arrangementVersions'
import { createNativeDraftRecovery } from '@lavozmisionera/core/setlists/nativeDraftRecovery'
import { createWorshipJournalStorage } from './worshipJournalStorage'

// Keep one shared identity: the journal's existing per-storage serialization uses it.
const journalStorage = createWorshipJournalStorage(AsyncStorage)

export function openNativeDraftRecovery(scope: WorshipScope, isActive: () => boolean) {
  return createNativeDraftRecovery({ scope, storage: AsyncStorage, uuid: uuidv4,
    isActive: () => isActive() && getCurrentUserSnapshot().user?.id === scope.userId })
}

/** The connected editor must dispose this repository when changing scope. */
export function openConnectedWorship(scope: WorshipScope) {
  if (!usesVpsBackend) throw new Error('Connected Worship requires the VPS device client')
  return createWorshipExchangeRepository({
    scope,
    storage: journalStorage,
    request: deviceApiRequest,
    uuid: uuidv4,
    isActive: () => getCurrentUserSnapshot().user?.id === scope.userId,
  })
}

export function openServiceArrangementCatalog(scope: WorshipScope, isActive: () => boolean) {
  if (!usesVpsBackend || !scope.annexId) throw new Error('A Service annex is required')
  return createArrangementCatalog({
    scope: { userId: scope.userId, churchId: scope.churchId, annexId: scope.annexId }, serviceId: scope.serviceId,
    request: deviceApiRequest,
    isActive: () => isActive() && getCurrentUserSnapshot().user?.id === scope.userId,
  })
}
