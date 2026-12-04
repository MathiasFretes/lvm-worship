import { buildConnectedWorshipPlan, createWorshipExchangeRepository, worshipScope, type ConnectedWorshipDraft, type WorshipEntry, type WorshipScope } from './worshipExchange'
import { parseWorshipContext } from './worshipPlan.js'

type Storage = { getItem(key: string): Promise<string | null> }
export type NativeDraftPreview = { kind: 'manual' | 'connected'; raw: string; draft: ConnectedWorshipDraft }
const fail = (message: string) => new Error(message)

/** Read-only access to the two previous native formats; never retries their operations. */
export function createNativeDraftRecovery(options: { scope: WorshipScope; storage: Storage; isActive(): boolean; uuid(): string }) {
  const scope = worshipScope(options.scope)
  const active = () => { if (!options.isActive()) throw fail('service.recovery.changed') }
  const key = (kind: NativeDraftPreview['kind']) => kind === 'manual'
    ? `lvm.worship.service-draft.v1.${scope.userId}`
    : `lvm.worship.connected.v1:${JSON.stringify([scope.userId, scope.churchId, scope.serviceId, scope.branchId])}`

  async function preview(kind: NativeDraftPreview['kind'], context: ConnectedWorshipDraft['context']): Promise<NativeDraftPreview | null> {
    active()
    if (!scope.annexId || (kind !== 'manual' && kind !== 'connected')) throw fail('service.recovery.invalid')
    const target = parseWorshipContext(context)
    if (target.serviceId !== scope.serviceId) throw fail('service.recovery.invalid')
    const raw = await options.storage.getItem(key(kind))
    active()
    if (raw === null) return null
    if (raw.length > 1000000) throw fail('service.recovery.invalid')
    let draft: ConnectedWorshipDraft
    try {
      if (kind === 'connected') {
        const repository = createWorshipExchangeRepository({
          scope: { ...scope, annexId: undefined },
          storage: { getItem: async () => raw, setItem: async () => { throw fail('Read-only recovery') } },
          isActive: options.isActive, uuid: options.uuid,
          request: async () => { throw fail('Recovery does not access the API') },
        })
        try {
          const saved = await repository.read()
          if (saved.pending) throw fail('service.recovery.pending')
          if (saved.exchange?.annexId && saved.exchange.annexId !== scope.annexId) throw fail('service.recovery.invalid')
          if (!saved.draft) return null
          draft = saved.draft
        } finally { repository.dispose() }
      } else draft = JSON.parse(raw) as ConnectedWorshipDraft
      const source = parseWorshipContext(draft.context)
      if (source.serviceId !== target.serviceId || source.setlistId !== target.setlistId) throw fail('service.recovery.invalid')
      // Reuse the destination journal's validation, including notes, keys and scoped versions.
      const repository = createWorshipExchangeRepository({
        scope, storage: { getItem: async () => JSON.stringify({ version: 1, scope, draft, exchange: null, generation: 0, savedGeneration: 0, localRevision: 0, pending: null, conflict: null }), setItem: async () => { throw fail('Read-only recovery') } },
        isActive: options.isActive, uuid: options.uuid, request: async () => { throw fail('Recovery does not access the API') },
      })
      try { await repository.read() } finally { repository.dispose() }
      if (!draft.entries.length) return null
      if (JSON.stringify(buildConnectedWorshipPlan(draft)).length > 200000) throw fail('service.recovery.invalid')
    } catch (error) {
      if ((error as Error).message === 'service.recovery.pending') throw error
      throw fail('service.recovery.invalid')
    }
    active()
    return { kind, raw, draft: JSON.parse(JSON.stringify(draft)) as ConnectedWorshipDraft }
  }

  async function confirm(value: NativeDraftPreview, context: ConnectedWorshipDraft['context']): Promise<WorshipEntry[]> {
    const current = await preview(value.kind, context)
    if (!current || current.raw !== value.raw) throw fail('service.recovery.changed')
    active()
    return current.draft.entries.map(entry => ({ ...entry, id: options.uuid() }))
  }
  return { preview, confirm }
}
