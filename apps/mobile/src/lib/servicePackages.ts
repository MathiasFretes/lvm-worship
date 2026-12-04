import * as Crypto from 'expo-crypto'
import { canonical } from '@lavozmisionera/core/setlists/servicePackages'
import { createNativeServicePackages } from './nativeServicePackages'
import { nativePackageStorage } from './nativePackageFiles'
import { getCurrentUserSnapshot, subscribeCurrentUser } from './currentUser'
import { deviceApiRequest, usesVpsBackend } from './supabase'
import { uuidv4 } from './uuid'
import { localStorageIO } from './worshipJournalStorage'

export const nativeServicePackages = createNativeServicePackages({
  storage: {
    read: key => localStorageIO(() => nativePackageStorage.read(key)),
    keys: () => localStorageIO(() => nativePackageStorage.keys()),
    update: (key, change) => localStorageIO(() => nativePackageStorage.update(key, change)),
  },
  hash: (value) =>
    Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      canonical(value),
    ),
  currentUserId: () => getCurrentUserSnapshot().user?.id ?? null,
  request: deviceApiRequest,
  uuid: uuidv4,
})
let cleanup: Promise<void> = Promise.resolve()
export function waitForNativePackageCleanup() {
  return cleanup
}
export function watchNativePackageAccounts(onError: (error: unknown) => void) {
  let previous: string | null | undefined
  function reconcile() {
    const state = getCurrentUserSnapshot()
    if (!usesVpsBackend || !state.resolved) return
    const owner = state.user?.id ?? null
    if (owner === previous) return
    previous = owner
    // Invalidate active preparations immediately, before asynchronous deletion.
    nativeServicePackages.invalidate()
    cleanup = cleanup
      .catch(() => undefined)
      .then(async () => {
        const owners = new Set(
          (await nativePackageStorage.keys()).map(
            (key) => JSON.parse(key)[0] as string,
          ),
        )
        for (const storedOwner of owners)
          if (storedOwner !== owner)
            await nativeServicePackages.clearAccount(storedOwner)
      })
    void cleanup.catch(onError)
  }
  const unsubscribe = subscribeCurrentUser(reconcile)
  reconcile()
  return unsubscribe
}
