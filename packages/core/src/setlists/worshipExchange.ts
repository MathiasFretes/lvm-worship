import { buildWorshipPlanFromSetlist, parseWorshipContext, toSong } from './worshipPlan.js'
import { arrangementSelectionCommand, arrangementSongInKey, createArrangementCatalog, parseArrangementSong, parseSelectedArrangement, selectArrangementVersion, type ArrangementSong, type SelectedArrangement } from './arrangementVersions'

export type WorshipScope = { userId: string; churchId: string; serviceId: string; branchId: string; annexId?: string }
export type WorshipEntry = {
  id: string
  song: { id: string; title: string; originalKey: string; chordpro_content: string }
  toKey: string | null
  arrangement?: SelectedArrangement
  snapshot?: ArrangementSong
  notes?: string | null
}
export type ConnectedWorshipDraft = { context: ReturnType<typeof parseWorshipContext>; entries: WorshipEntry[] }
export type WorshipExchange = {
  context: ReturnType<typeof parseWorshipContext>
  revision: number
  serviceRevision: number
  canPrepare: boolean
  [key: string]: unknown
}
type Selection = Parameters<typeof arrangementSelectionCommand>[0]['selections'][number]
type Operation = { id: string; generation: number; selections?: Selection[]; input: { plan: ReturnType<typeof buildWorshipPlanFromSetlist>; revision: number; serviceRevision: number } }
export type ConnectedWorshipState = {
  version: 1
  scope: WorshipScope
  exchange: WorshipExchange | null
  draft: ConnectedWorshipDraft | null
  generation: number
  savedGeneration: number
  localRevision: number
  pending: Operation | null
  conflict: { status: 409; message: string } | null
}
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }
type Options = {
  scope: WorshipScope
  storage: Storage
  request(path: string, init: RequestInit): Promise<Response>
  uuid(): string
  isActive(): boolean
  runExclusive?<T>(key: string, run: () => Promise<T>): Promise<T>
}
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const queues = new WeakMap<Storage, Map<string, Promise<unknown>>>()
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value
const sameDocument = (left: unknown, right: unknown) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right))
const error = (message: string, status?: number) => Object.assign(new Error(message), { status })

export function worshipScope(input: WorshipScope): WorshipScope {
  if (typeof input.userId !== 'string' || !input.userId.trim() || input.userId.length > 200 ||
    !uuidPattern.test(input.churchId) || !uuidPattern.test(input.branchId) ||
    typeof input.serviceId !== 'string' || !input.serviceId.trim() || input.serviceId.length > 200 ||
    (input.annexId !== undefined && !uuidPattern.test(input.annexId))) throw error('Invalid Worship scope')
  return { userId: input.userId, churchId: input.churchId, serviceId: input.serviceId, branchId: input.branchId, ...(input.annexId ? { annexId: input.annexId } : {}) }
}

/** Keep versioned snapshots structured: literal lyrics must not round-trip through ChordPro. */
export function buildConnectedWorshipPlan(draft: ConnectedWorshipDraft): ReturnType<typeof buildWorshipPlanFromSetlist> {
  const context = parseWorshipContext(draft.context)
  if (!draft.entries.length) throw error('El repertorio está vacío')
  return { schemaVersion: '0.1', serviceId: context.serviceId, setlistId: context.setlistId, name: context.name,
    songs: draft.entries.map(entry => entry.arrangement
      ? arrangementSongInKey(parseSelectedArrangement(entry.arrangement).snapshot, entry.toKey)
      : entry.snapshot ? arrangementSongInKey(entry.snapshot, entry.toKey)
        : buildWorshipPlanFromSetlist({ context, songs: [entry.song], items: [{ songId: entry.song.id, sourceSong: entry.song, toKey: entry.toKey }] }).songs[0]),
  }
}

/** RN/DOM-free journal. The host supplies account lifecycle and authenticated transport. */
export function createWorshipExchangeRepository(options: Options) {
  const scope = Object.freeze(worshipScope(options.scope))
  const key = `lvm.worship.connected.v1:${JSON.stringify([scope.userId, scope.churchId, scope.serviceId, scope.branchId, ...(scope.annexId ? [scope.annexId] : [])])}`
  const path = `/api/churches/${scope.churchId}/services/${encodeURIComponent(scope.serviceId)}/worship`
  let disposed = false
  let flight: Promise<ConnectedWorshipState> | null = null
  const controllers = new Set<AbortController>()
  const active = () => { if (disposed || !options.isActive()) throw error('Worship scope is no longer active', 409) }
  const sameContext = (context: ReturnType<typeof parseWorshipContext>) => {
    parseWorshipContext(context)
    if (context.serviceId !== scope.serviceId) throw error('Context belongs to another service')
  }
  function validateDraft(draft: ConnectedWorshipDraft) {
    sameContext(draft.context)
    if (!Array.isArray(draft.entries) || draft.entries.length > 500) throw error('Invalid Worship entries')
    const ids = new Set<string>()
    for (const entry of draft.entries) {
      if (entry.notes !== undefined && entry.notes !== null && (typeof entry.notes !== 'string' || entry.notes.length > 10000)) throw error('Invalid Worship occurrence notes')
      if (!uuidPattern.test(entry.id) || ids.has(entry.id) || !entry.song?.id || typeof entry.song.title !== 'string') throw error('Invalid Worship occurrence')
      ids.add(entry.id)
      if (entry.arrangement) {
        const selected = parseSelectedArrangement(entry.arrangement)
        if (entry.snapshot || !scope.annexId || selected.churchId !== scope.churchId || selected.annexId !== scope.annexId || selected.snapshot.songId !== entry.song.id) throw error('Arrangement belongs to another scope')
        arrangementSongInKey(selected.snapshot, entry.toKey)
      } else if (entry.snapshot) {
        const snapshot = parseArrangementSong(entry.snapshot)
        if (snapshot.songId !== entry.song.id) throw error('Invalid Worship snapshot')
        arrangementSongInKey(snapshot, entry.toKey)
      } else toSong(entry.song, undefined, entry.toKey)
    }
  }
  function validateExchange(value: WorshipExchange): WorshipExchange {
    sameContext(value.context)
    if (scope.annexId && value.annexId !== scope.annexId) throw error('Service annex changed', 409)
    if (!Number.isSafeInteger(value.revision) || value.revision < 0 || !Number.isSafeInteger(value.serviceRevision) || value.serviceRevision < 1 || typeof value.canPrepare !== 'boolean') throw error('Invalid Worship exchange')
    return value
  }
  async function readUnchecked(): Promise<ConnectedWorshipState> {
    const raw = await options.storage.getItem(key)
    if (!raw) return { version: 1, scope, exchange: null, draft: null, generation: 0, savedGeneration: 0, localRevision: 0, pending: null, conflict: null }
    const state = JSON.parse(raw) as ConnectedWorshipState
    if (state.version !== 1 || JSON.stringify(worshipScope(state.scope)) !== JSON.stringify(scope) ||
      !Number.isSafeInteger(state.localRevision) || state.localRevision < 0 || !Number.isSafeInteger(state.generation) || state.generation < 0 || !Number.isSafeInteger(state.savedGeneration) || state.savedGeneration < 0 || state.savedGeneration > state.generation) throw error('Invalid saved Worship journal')
    if (state.exchange) validateExchange(state.exchange)
    if (state.draft) validateDraft(state.draft)
    if (state.pending && (!uuidPattern.test(state.pending.id) || !Number.isSafeInteger(state.pending.generation) || state.pending.generation < 0 || state.pending.generation > state.generation ||
      state.pending.input.plan?.serviceId !== scope.serviceId || !Number.isSafeInteger(state.pending.input.revision) || state.pending.input.revision < 0 ||
      !Number.isSafeInteger(state.pending.input.serviceRevision) || state.pending.input.serviceRevision < 1)) throw error('Invalid saved Worship operation')
    if (state.conflict && (!state.pending || state.conflict.status !== 409)) throw error('Invalid saved Worship conflict')
    if (state.pending?.selections) arrangementCommand(state.pending)
    return state
  }
  function arrangementCommand(operation: Operation) {
    if (!scope.annexId || !operation.selections) throw error('An annex is required for arrangement versions')
    const command = arrangementSelectionCommand({ scope: { userId: scope.userId, churchId: scope.churchId, annexId: scope.annexId },
      serviceId: scope.serviceId, operationId: operation.id, revision: operation.input.revision, serviceRevision: operation.input.serviceRevision, selections: operation.selections })
    if (!sameDocument(command.expectedSongs, operation.input.plan.songs)) throw error('Invalid saved arrangement operation')
    return command
  }
  // Multiple mounted repositories sharing native storage cannot race their
  // read/modify/write cycles. Each queued operation remains one atomic record.
  function serial<T>(run: () => Promise<T>): Promise<T> {
    let byKey = queues.get(options.storage)
    if (!byKey) { byKey = new Map(); queues.set(options.storage, byKey) }
    const task = (byKey.get(key) || Promise.resolve()).then(() => options.runExclusive ? options.runExclusive(key, run) : run())
    const settled = task.then(() => undefined, () => undefined)
    byKey.set(key, settled)
    void settled.then(() => { if (byKey?.get(key) === settled) byKey.delete(key) })
    return task
  }
  const read = () => serial(async () => { active(); const state = await readUnchecked(); active(); return clone(state) })
  const change = (update: (state: ConnectedWorshipState) => ConnectedWorshipState) => serial(async () => {
    active()
    const state = await readUnchecked()
    active()
    const next = update(state)
    if (next !== state) {
      next.localRevision = state.localRevision + 1
      await options.storage.setItem(key, JSON.stringify(next))
    }
    active()
    return clone(next)
  })
  async function exchangeRequest(method: 'GET' | 'PUT', operation?: Operation): Promise<WorshipExchange> {
    active()
    const controller = new AbortController()
    controllers.add(controller)
    try {
      const command = operation?.selections ? arrangementCommand(operation) : null
      const response = await options.request(command?.path || path, command ? { ...command.init, signal: controller.signal } : { method, signal: controller.signal, cache: 'no-store', headers: {
        'X-LVM-Account': scope.userId,
        ...(operation ? { 'Content-Type': 'application/json', 'X-LVM-Operation': operation.id } : {}),
      }, body: operation ? JSON.stringify(operation.input) : undefined })
      const body = await response.json()
      active()
      if (!response.ok) throw error(typeof body?.message === 'string' ? body.message : `Worship API ${response.status}`, response.status)
      return validateExchange(body)
    } finally { controllers.delete(controller) }
  }
  async function refresh() {
    const before = await read()
    if (before.pending) throw error('Resolve the pending Worship operation before refreshing', 409)
    const exchange = await exchangeRequest('GET')
    const restoredDraft = !before.draft && exchange.plan ? await restorePlan(exchange) : null
    return change(state => {
      if (state.pending) throw error('A Worship operation was queued while refreshing', 409)
      if (state.exchange && (exchange.revision < state.exchange.revision || exchange.serviceRevision < state.exchange.serviceRevision)) return state
      if (state.draft) return { ...state, exchange }
      if (restoredDraft) {
        return { ...state, exchange, draft: restoredDraft, generation: 1, savedGeneration: 1 }
      }
      return { ...state, exchange, draft: { context: exchange.context, entries: [] } }
    })
  }
  async function restorePlan(exchange: WorshipExchange): Promise<ConnectedWorshipDraft> {
    const plan = exchange.plan as ReturnType<typeof buildWorshipPlanFromSetlist>
    if (plan?.schemaVersion !== '0.1' || plan.serviceId !== scope.serviceId || plan.setlistId !== exchange.context.setlistId || typeof plan.name !== 'string' || !plan.name.trim() || !Array.isArray(plan.songs) || !plan.songs.length || plan.songs.length > 500) throw error('Invalid Worship plan')
    const entries: WorshipEntry[] = plan.songs.map(value => {
      const snapshot = parseArrangementSong(value)
      return { id: options.uuid(), song: { id: snapshot.songId, title: snapshot.title, originalKey: snapshot.key, chordpro_content: '' }, toKey: snapshot.key, snapshot }
    })
    if (scope.annexId) {
      const controller = new AbortController()
      controllers.add(controller)
      try {
        const response = await options.request('/api/data/rpc/get_worship_arrangement_occurrences', {
          method: 'POST', cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', 'X-LVM-Account': scope.userId },
          body: JSON.stringify({ p_church_id: scope.churchId, p_service_id: scope.serviceId, p_plan_revision: exchange.revision }),
        })
        const rows = await response.json()
        active()
        if (!response.ok) throw error(`Worship provenance API ${response.status}`, response.status)
        if (!Array.isArray(rows) || rows.length > entries.length) throw error('Invalid Worship provenance')
        const catalog = createArrangementCatalog({ scope: { userId: scope.userId, churchId: scope.churchId, annexId: scope.annexId }, serviceId: scope.serviceId, request: options.request, isActive: () => !disposed && options.isActive() })
        const seen = new Set<number>()
        const versions = new Map<string, Awaited<ReturnType<typeof catalog.versions>>>()
        for (const row of rows) {
          if (!row || !Number.isSafeInteger(row.ordinal) || row.ordinal < 1 || row.ordinal > entries.length || seen.has(row.ordinal) || !uuidPattern.test(row.arrangementId) || !Number.isSafeInteger(row.revision) || row.revision < 1) throw error('Invalid Worship provenance')
          seen.add(row.ordinal)
          if (!versions.has(row.arrangementId)) versions.set(row.arrangementId, await catalog.versions(row.arrangementId))
          const version = versions.get(row.arrangementId)!.find(value => value.revision === row.revision)
          if (!version) throw error('Worship arrangement version is unavailable')
          const selected = selectArrangementVersion(version, catalog.scope)
          const entry = entries[row.ordinal - 1]
          if (!sameDocument(arrangementSongInKey(selected.snapshot, entry.toKey), entry.snapshot)) throw error('Worship provenance does not match the musical snapshot')
          delete entry.snapshot
          entry.arrangement = selected
          entry.song.originalKey = selected.snapshot.key
        }
      } finally { controllers.delete(controller) }
    }
    const draft = { context: { ...exchange.context, name: plan.name }, entries }
    validateDraft(draft)
    return draft
  }
  async function edit(update: (draft: ConnectedWorshipDraft) => ConnectedWorshipDraft) {
    return change(state => {
      if (!state.draft || !state.exchange?.canPrepare) throw error('Worship preparation is not available', 403)
      const draft = clone(update(clone(state.draft)))
      validateDraft(draft)
      return { ...state, draft, generation: state.generation + 1 }
    })
  }
  async function replaceEntries(entries: WorshipEntry[], expectedGeneration: number) {
    return change(state => {
      if (state.pending || state.generation !== expectedGeneration) throw error('The draft changed while preparing recovery', 409)
      if (!state.draft || !state.exchange?.canPrepare) throw error('Worship preparation is not available', 403)
      const draft = { ...state.draft, entries: clone(entries) }
      validateDraft(draft)
      return { ...state, draft, generation: state.generation + 1 }
    })
  }
  /** Seed only an untouched journal; a download never replaces a musician's work. */
  async function initializeOfflineEntries(entries: WorshipEntry[], serviceRevision: number, setlistId: string) {
    return change(state => {
      if (!state.draft || !state.exchange) throw error('Worship context is unavailable', 428)
      if (state.pending || state.generation || state.draft.entries.length || state.exchange.plan) return state
      if (!state.exchange.canPrepare) throw error('Worship preparation is not available', 403)
      if (state.exchange.serviceRevision !== serviceRevision || state.exchange.context.setlistId !== setlistId) throw error('The downloaded Service changed', 409)
      const draft = { ...state.draft, entries: clone(entries) }
      validateDraft(draft)
      return { ...state, draft, generation: 1 }
    })
  }
  async function queue() {
    return change(state => {
      if (state.pending) throw error('A Worship operation is already pending', 409)
      if (!state.draft || !state.exchange?.canPrepare) throw error('Worship preparation is not available', 403)
      if (state.draft.context.setlistId !== state.exchange.context.setlistId) throw error('The Service setlist changed', 409)
      const id = options.uuid()
      if (!uuidPattern.test(id)) throw error('Invalid Worship operation ID')
      const plan = buildConnectedWorshipPlan(state.draft)
      if (JSON.stringify(plan).length > 200000) throw error('Worship proposal is too large')
      const selections: Selection[] | undefined = state.draft.entries.some(entry => entry.arrangement)
        ? state.draft.entries.map((entry, index) => entry.arrangement ? { version: entry.arrangement, key: entry.toKey } : { song: plan.songs[index], key: null }) : undefined
      // The version-selection endpoint derives its name from Service, not the draft.
      if (selections) plan.name = state.exchange.context.name
      const operation: Operation = { id, generation: state.generation, ...(selections ? { selections } : {}), input: { plan, revision: state.exchange.revision, serviceRevision: state.exchange.serviceRevision } }
      if (selections) arrangementCommand(operation)
      return { ...state, pending: operation, conflict: null }
    })
  }
  async function sendPending() {
    const state = await read()
    if (!state.pending) return state
    if (state.conflict) throw error(state.conflict.message, 409)
    const operation = state.pending
    let exchange: WorshipExchange
    try { exchange = await exchangeRequest('PUT', operation) }
    catch (failure) {
      if ((failure as { status?: number }).status === 409) await change(current => current.pending?.id === operation.id
        ? { ...current, conflict: { status: 409, message: (failure as Error).message } } : current)
      throw failure
    }
    if (exchange.revision !== operation.input.revision + 1 || exchange.serviceRevision !== operation.input.serviceRevision || exchange.context.setlistId !== operation.input.plan.setlistId) throw error('Invalid Worship acknowledgement')
    // Also recover older journals queued before this Service-owned field was canonicalized.
    const expectedPlan = operation.selections ? { ...operation.input.plan, name: state.exchange?.context.name } : operation.input.plan
    if (operation.selections && !sameDocument(exchange.plan, expectedPlan)) throw error('Invalid arrangement acknowledgement')
    return change(current => current.pending?.id !== operation.id ? current : {
      ...current, exchange, pending: null, conflict: null, savedGeneration: operation.generation,
      // The acknowledgement never replaces the editor's newer local draft.
    })
  }
  const flush = () => {
    if (flight) return flight
    const task = sendPending()
    flight = task
    void task.then(() => { if (flight === task) flight = null }, () => { if (flight === task) flight = null })
    return task
  }
  const cancelPending = () => {
    if (flight) return Promise.reject(error('A Worship request is still running', 409))
    return change(state => ({ ...state, pending: null, conflict: null }))
  }
  return { scope, read, refresh, edit, replaceEntries, initializeOfflineEntries, queue, flush, cancelPending,
    dispose() { disposed = true; controllers.forEach(controller => controller.abort()); controllers.clear() },
  }
}
