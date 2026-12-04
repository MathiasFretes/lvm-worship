import { createSongImport } from '@lavozmisionera/core/songs/bulkImport'

/** Native transport boundary kept RN-free for device-session regression tests. */
export function createNativeSongImport(options: {
  accountId: string; enabled: boolean; isActive(): boolean; currentAccount(): string | undefined; uuid(): string
  storage: { getItem(key: string): Promise<string | null>; setItem(key: string, raw: string): Promise<void> }
  request(path: string, init: RequestInit): Promise<Response>
}) {
  if (!options.enabled || !options.accountId) throw new Error('bulk.unavailable')
  return createSongImport({ accountId: options.accountId, storage: options.storage, uuid: options.uuid,
    isActive: () => options.isActive() && options.currentAccount() === options.accountId,
    request: async input => {
      const response = await options.request('/api/data/rpc/mutate_editor_song', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      })
      if (!response.ok) throw Object.assign(new Error('bulk.failed'), { status: response.status })
      return response.json()
    } })
}
