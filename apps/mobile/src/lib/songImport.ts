import AsyncStorage from '@react-native-async-storage/async-storage'
import { createNativeSongImport } from './nativeSongImport'
import { deviceApiRequest, usesVpsBackend } from './supabase'
import { getCurrentUserSnapshot } from './currentUser'
import { uuidv4 } from './uuid'

export function openSongImport(accountId: string, isActive: () => boolean) {
  return createNativeSongImport({ accountId, enabled: usesVpsBackend, storage: AsyncStorage, uuid: uuidv4,
    isActive, currentAccount: () => getCurrentUserSnapshot().user?.id, request: deviceApiRequest })
}
