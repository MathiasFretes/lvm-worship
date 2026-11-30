import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createWorshipExchangeRepository, buildConnectedWorshipPlan } from '@lavozmisionera/core/setlists/worshipExchange'
import { createArrangementCatalog } from '@lavozmisionera/core/setlists/arrangementVersions'
import { arrangementCatalogGenres, arrangementVersionEntry, filterArrangementCatalog } from '@lavozmisionera/core/setlists/arrangementPicker'
import { Button, Card, Field, Input, Toolbar } from '../../components/ui/layout-kit'
import PageContainer from '../../components/layout/PageContainer'
import KeySelector from '../../components/KeySelector'
import { useSongs } from '../../hooks/useSongs'
import { useAuth } from '../../hooks/useAuth'
import { prepareOfflineShell } from './offlineShell'
import { grantOfflineAccess } from '../../utils/setlists/offlineAccess'
import { listServiceDrafts, serviceScope } from './serviceDrafts'
import { previewServiceDraft, confirmServiceDraftPreview } from './recoverServiceDraft'
import './annex-service-workspace.css'

const storage = { getItem: async key => localStorage.getItem(key), setItem: async (key, value) => localStorage.setItem(key, value) }
const mainBranch = '00000000-0000-4000-8000-000000000000'
const request = (path, init) => fetch(path, { ...init, credentials: 'same-origin' })
const message = failure => failure?.status === 501 ? 'connectedArrangements.unsupported' : failure?.status === 401 || failure?.status === 403 || failure?.status === 404
  ? 'connectedArrangements.noAccess' : failure?.status === 409 ? 'connectedArrangements.conflict' : 'connectedArrangements.failure'
const runExclusive = (key, run) => {
  if (!navigator.locks) return Promise.reject(Object.assign(new Error('This browser cannot coordinate offline drafts safely'), { status: 501 }))
  return navigator.locks.request(key, run)
}

export default function AnnexServiceWorkspace({ userId, churchId, serviceId, annexId }) {
  const { t } = useTranslation('pages')
  const { session } = useAuth()
  const actor = useRef(session?.user?.id || userId)
  actor.current = session?.user?.id || userId
  const scope = useMemo(() => ({ userId, churchId, serviceId, annexId, branchId: mainBranch }), [userId, churchId, serviceId, annexId])
  const catalog = useSongs()
  const repository = useRef(null)
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [preparing, setPreparing] = useState(false)
  const [offlineReady, setOfflineReady] = useState(false)
  const [previousDrafts, setPreviousDrafts] = useState(null)
  const [recovery, setRecovery] = useState(null)
  const [recovering, setRecovering] = useState(false)
  const [query, setQuery] = useState('')
  const [arrangements, setArrangements] = useState(null)
  const [versions, setVersions] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [browsing, setBrowsing] = useState(false)
  const [catalogError, setCatalogError] = useState('')
  const [arrangementQuery, setArrangementQuery] = useState('')
  const [preparationFilter, setPreparationFilter] = useState('')
  const [genreFilter, setGenreFilter] = useState('')
  const catalogGeneration = useRef(0)
  const sending = useRef(null)
  const adding = useRef(false)
  const intent = useRef(null)
  const adopt = useCallback((repo, next) => {
    if (repository.current === repo) setState(old => old && old.localRevision > next.localRevision ? old : next)
  }, [])
  const send = useCallback(async (repo, queue = false) => {
    if (repository.current !== repo || sending.current === repo) return
    sending.current = repo; setBusy(true); setError('')
    try {
      const saved = await repo.read()
      const next = queue && !saved.pending ? await repo.queue() : saved
      adopt(repo, next)
      if (next.pending && !next.conflict) adopt(repo, await repo.flush())
    } catch (failure) {
      if (repository.current === repo) {
        setError(message(failure))
        try { adopt(repo, await repo.read()) } catch { /* Retain the visible draft on storage errors. */ }
      }
    } finally { if (sending.current === repo) sending.current = null; if (repository.current === repo) setBusy(false) }
  }, [adopt])
  useEffect(() => {
    const repo = createWorshipExchangeRepository({ scope, storage, request, runExclusive, uuid: () => crypto.randomUUID(), isActive: () => actor.current === userId })
    repository.current = repo
    setPreparationFilter(''); setGenreFilter(''); setArrangementQuery('')
    setLoading(true); setState(null); setError('')
    void (async () => {
      try {
        const saved = await repo.read()
        adopt(repo, saved)
        if (!saved.exchange) adopt(repo, await repo.refresh())
        else if (saved.pending && !saved.conflict) await send(repo)
      } catch (failure) { if (repository.current === repo) setError(message(failure)) }
      finally { if (repository.current === repo) setLoading(false) }
    })()
    const reconnect = () => void send(repo)
    const updated = () => { void repo.read().then(next => adopt(repo, next)).catch(failure => { if (repository.current === repo) setError(message(failure)) }) }
    window.addEventListener('online', reconnect)
    window.addEventListener('storage', updated)
    return () => { repository.current = null; repo.dispose(); window.removeEventListener('online', reconnect); window.removeEventListener('storage', updated) }
  }, [scope, userId, adopt, send])
  async function edit(change) {
    const repo = repository.current
    if (!repo) throw new Error('Inactive service')
    const next = await repo.edit(change)
    if (repository.current !== repo) throw new Error('Service changed')
    adopt(repo, next); setError('')
  }
  const change = update => void edit(update).catch(failure => setError(message(failure)))
  async function refresh() {
    const repo = repository.current
    if (!repo || sending.current === repo) return
    setBusy(true); setError('')
    try { adopt(repo, await repo.refresh()) } catch (failure) { if (repository.current === repo) setError(message(failure)) }
    finally { if (repository.current === repo) setBusy(false) }
  }
  async function prepareOffline() {
    const repo = repository.current
    if (!repo || preparing || session?.user?.id !== userId) return
    setPreparing(true); setError('')
    try {
      const saved = await repo.read()
      if (!saved.draft) throw new Error('The service is not available yet')
      await prepareOfflineShell()
      if (repository.current !== repo || actor.current !== userId) return
      grantOfflineAccess(userId)
      setOfflineReady(true)
    } catch (failure) { if (repository.current === repo) setError(message(failure)) }
    finally { if (repository.current === repo) setPreparing(false) }
  }
  function arrangementCatalog(repo) {
    return createArrangementCatalog({ scope, serviceId, request, isActive: () => repository.current === repo && actor.current === userId })
  }
  async function browse(row) {
    const repo = repository.current
    if (!repo) return
    const generation = ++catalogGeneration.current
    setBrowsing(true); setCatalogError(''); setChosen(null)
    try {
      const source = arrangementCatalog(repo)
      const rows = row ? await source.versions(row.id) : await source.list()
      if (repository.current !== repo || generation !== catalogGeneration.current) return
      if (row) setVersions(rows.sort((a, b) => b.revision - a.revision))
      else { setArrangements(rows); setVersions(null) }
    } catch (failure) { if (repository.current === repo && generation === catalogGeneration.current) setCatalogError(message(failure)) }
    finally { if (repository.current === repo && generation === catalogGeneration.current) setBrowsing(false) }
  }
  async function addVersion() {
    if (!chosen || adding.current) return
    const repo = repository.current
    const key = `${chosen.id}:${chosen.revision}`
    if (intent.current?.key !== key) intent.current = { key, id: crypto.randomUUID() }
    adding.current = true
    try {
      const entry = arrangementVersionEntry(chosen, scope, intent.current.id)
      await edit(draft => draft.entries.some(item => item.id === entry.id) ? draft : { ...draft, entries: [...draft.entries, entry] })
      setChosen(null); intent.current = null
    } catch (failure) { if (repository.current === repo) setError(message(failure)) }
    finally { adding.current = false }
  }
  function move(id, direction) {
    change(draft => {
      const entries = draft.entries.slice(), index = entries.findIndex(entry => entry.id === id)
      if (index >= 0 && entries[index + direction]) [entries[index], entries[index + direction]] = [entries[index + direction], entries[index]]
      return { ...draft, entries }
    })
  }
  function download() {
    try {
      const plan = buildConnectedWorshipPlan(state.draft)
      const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a'); a.href = url; a.download = 'WorshipPlan.json'; a.click(); URL.revokeObjectURL(url)
    } catch (failure) { setError(message(failure)) }
  }
  function listPrevious() {
    try {
      setPreviousDrafts(listServiceDrafts(localStorage, serviceScope(userId, churchId, serviceId)))
      setRecovery(null); setError('')
    } catch { setError('connectedArrangements.failure') }
  }
  function previewPrevious(key) {
    try {
      if (!state?.draft || state.pending) throw new Error('Resolve the pending operation first')
      const preview = previewServiceDraft(localStorage, scope, key, state.draft.context)
      setRecovery({ preview, generation: state.generation }); setError('')
    } catch (failure) { setRecovery(null); setError(`connectedArrangements.${failure.recoveryKey || 'failure'}`) }
  }
  async function recoverPrevious() {
    const repo = repository.current
    if (!repo || !recovery || recovering) return
    setRecovering(true); setError('')
    try {
      const entries = confirmServiceDraftPreview(localStorage, recovery.preview, scope, state.draft.context)
      const next = await repo.replaceEntries(entries, recovery.generation)
      if (repository.current !== repo) return
      adopt(repo, next); setRecovery(null); setPreviousDrafts(null)
    } catch (failure) { if (repository.current === repo) setError(failure.recoveryKey ? `connectedArrangements.${failure.recoveryKey}` : message(failure)) }
    finally { if (repository.current === repo) setRecovering(false) }
  }
  const canEdit = !!state?.exchange?.canPrepare && !recovering
  const entries = state?.draft?.entries || []
  const songs = catalog.songs.filter(song => `${song.title} ${(song.authors || []).join(' ')}`.toLowerCase().includes(query.toLowerCase())).slice(0, 50)
  const rows = versions || (arrangements && filterArrangementCatalog(arrangements, arrangementQuery, preparationFilter, genreFilter)) || []
  return <PageContainer className="lvm-annex-workspace">
    <h1>{state?.draft?.context.title || t('connectedArrangements.title')}</h1>
    <p>{t('connectedArrangements.scope')}</p>
    {loading && <p role="status">{t('common:loading')}</p>}
    {error && <p role="alert">{t(error)}</p>}
    <Toolbar>
      <Button disabled={busy || !!state?.pending} onClick={() => void refresh()}>{t('connectedArrangements.refresh')}</Button>
      <Button disabled={busy || !canEdit || !entries.length || !!state?.conflict} onClick={() => void send(repository.current, true)}>{t(state?.pending ? 'connectedArrangements.retry' : 'connectedArrangements.send')}</Button>
      {state?.pending && <Button disabled={busy} onClick={async () => { const repo = repository.current; try { adopt(repo, await repo.cancelPending()); setError('') } catch (failure) { setError(message(failure)) } }}>{t('connectedArrangements.cancel')}</Button>}
      <Button disabled={!entries.length} onClick={download}>{t('connectedArrangements.export')}</Button>
      <Button disabled={preparing || !state?.draft || session?.user?.id !== userId} onClick={() => void prepareOffline()}>{t(preparing ? 'common:loading' : 'connectedArrangements.prepareOffline')}</Button>
      <a href={`/service/services/${encodeURIComponent(serviceId)}?churchId=${encodeURIComponent(churchId)}`}>{t('connectedArrangements.return')}</a>
      <a href={`/setlist?churchId=${encodeURIComponent(churchId)}&serviceId=${encodeURIComponent(serviceId)}`}>{t('connectedArrangements.previous')}</a>
      <Button disabled={!canEdit || !!state?.pending || recovering} onClick={listPrevious}>{t('connectedArrangements.recover')}</Button>
    </Toolbar>
    <p role="status">{t(state?.conflict ? 'connectedArrangements.conflict' : state?.pending ? 'connectedArrangements.pending' : state && state.generation > state.savedGeneration ? 'connectedArrangements.local' : 'connectedArrangements.ready')}</p>
    {offlineReady && <p role="status">{t('connectedArrangements.offlineReady')}</p>}
    {previousDrafts && <Card as="section" aria-label={t('connectedArrangements.recover')}>
      <h2>{t('connectedArrangements.recover')}</h2>
      <p>{t('connectedArrangements.recoveryHint')}</p>
      {!previousDrafts.length && <p>{t('connectedArrangements.recoveryEmpty')}</p>}
      <ul>{previousDrafts.map(({ key, draft }, index) => <li key={key}><Button disabled={!!state?.pending || recovering} onClick={() => previewPrevious(key)}>{draft.name || t('connectedArrangements.recoveryUntitled')} · {index + 1}</Button></li>)}</ul>
      {recovery && <section aria-label={t('connectedArrangements.recoveryPreview')}>
        <h3>{recovery.preview.name || t('connectedArrangements.recoveryUntitled')}</h3>
        <ol>{recovery.preview.songs.map((song, index) => <li key={index}>{song.title} · {song.key}{recovery.preview.notes[index] && <p>{recovery.preview.notes[index]}</p>}</li>)}</ol>
        <p>{t('connectedArrangements.recoveryConfirm')}</p>
        <Button disabled={recovering || !!state?.pending || !canEdit} onClick={() => void recoverPrevious()}>{t('connectedArrangements.recoveryCopy')}</Button>
      </section>}
      <Button disabled={recovering} onClick={() => { setPreviousDrafts(null); setRecovery(null) }}>{t('connectedArrangements.recoveryClose')}</Button>
    </Card>}
    <div className="lvm-annex-workspace__columns">
      <Card as="section"><h2>{t('connectedArrangements.repertoire')}</h2>
        {!entries.length && <p>{t('connectedArrangements.empty')}</p>}
        <ol>{entries.map((entry, index) => <li key={entry.id}>
          <strong>{entry.song.title}</strong>
          {entry.notes && <p>{entry.notes}</p>}
          {entry.arrangement && <p>{t('connectedArrangements.version', { name: entry.arrangement.name, revision: entry.arrangement.revision })}</p>}
          <Field label={t('connectedArrangements.key', { title: entry.song.title })}><KeySelector disabled={!canEdit} baseKey={entry.song.originalKey} valueKey={entry.toKey || entry.song.originalKey} onChange={toKey => change(draft => ({ ...draft, entries: draft.entries.map(item => item.id === entry.id ? { ...item, toKey } : item) }))} /></Field>
          <Toolbar><Button disabled={!canEdit || !index} onClick={() => move(entry.id, -1)} aria-label={t('connectedArrangements.up', { title: entry.song.title })}>↑</Button>
            <Button disabled={!canEdit || index === entries.length - 1} onClick={() => move(entry.id, 1)} aria-label={t('connectedArrangements.down', { title: entry.song.title })}>↓</Button>
            <Button disabled={!canEdit} onClick={() => change(draft => ({ ...draft, entries: draft.entries.flatMap(item => item.id === entry.id ? [item, { ...item, id: crypto.randomUUID() }] : [item]) }))}>{t('connectedArrangements.duplicate')}</Button>
            <Button disabled={!canEdit} onClick={() => change(draft => ({ ...draft, entries: draft.entries.filter(item => item.id !== entry.id) }))}>{t('connectedArrangements.remove')}</Button></Toolbar>
        </li>)}</ol>
      </Card>
      <div><Card as="section"><h2>{t('connectedArrangements.arrangements')}</h2>
        <Button disabled={browsing || !canEdit} onClick={() => void browse()}>{t('connectedArrangements.load')}</Button>
        <Input label={t('connectedArrangements.search')} type="search" value={arrangementQuery} onChange={event => setArrangementQuery(event.target.value)} />
        {!versions && <>
          <fieldset><legend>{t('connectedArrangements.preparationFilter')}</legend><Toolbar>
            {['', 'new', 'rehearsed', 'assembled'].map(value => <label key={value}><input type="radio" name="arrangement-preparation" checked={preparationFilter === value} onChange={() => setPreparationFilter(value)} /> {t(`connectedArrangements.preparation.${value || 'all'}`)}</label>)}
          </Toolbar></fieldset>
          <fieldset><legend>{t('connectedArrangements.genreFilter')}</legend><Toolbar>
            {['', ...arrangementCatalogGenres(arrangements || [])].map(value => <label key={value}><input type="radio" name="arrangement-genre" checked={genreFilter === value} onChange={() => setGenreFilter(value)} /> {value || t('connectedArrangements.preparation.all')}</label>)}
          </Toolbar></fieldset>
        </>}
        {browsing && <p role="status">{t('common:loading')}</p>}
        {catalogError && <p role="alert">{t(catalogError)}</p>}
        {versions && <Button onClick={() => { catalogGeneration.current++; setVersions(null); setChosen(null); setBrowsing(false) }}>{t('connectedArrangements.back')}</Button>}
        {!browsing && !catalogError && arrangements && !rows.length && <p>{t('connectedArrangements.noResults')}</p>}
        <ul>{!browsing && !catalogError && rows.map(row => <li key={`${row.id}:${row.revision}`}><Button disabled={!canEdit} onClick={() => versions ? (intent.current = null, setChosen(row)) : void browse(row)} aria-pressed={versions ? chosen?.revision === row.revision : undefined}>{versions ? t('connectedArrangements.version', { name: row.document.name, revision: row.revision }) : `${row.document.name} · ${row.document.song.title}`}</Button></li>)}</ul>
        {chosen && <section aria-label={t('connectedArrangements.preview')}><h3>{chosen.document.song.title} · {chosen.document.song.key}</h3>
          {chosen.document.song.sections.slice(0, 2).map((section, index) => <div key={index}><strong>{section.label}</strong>{section.lines.slice(0, 3).map((line, n) => <p key={n}><span className="lvm-annex-workspace__chords">{line.chords.map(chord => chord.symbol).join(' · ')}</span><br />{line.text}</p>)}</div>)}
          <p>{t('connectedArrangements.previewHint')}</p><Button disabled={!canEdit} onClick={() => void addVersion()}>{t('connectedArrangements.addVersion')}</Button>
        </section>}
      </Card>
      <Card as="section"><h2>{t('connectedArrangements.songs')}</h2>
        <Input label={t('connectedArrangements.searchSongs')} type="search" value={query} onChange={event => setQuery(event.target.value)} />
        {catalog.loading ? <p role="status">{t('common:loading')}</p> : catalog.error ? <><p role="alert">{t('connectedArrangements.failure')}</p><Button onClick={catalog.retry}>{t('connectedArrangements.retry')}</Button></> : <ul>{songs.map(song => <li key={song.id}><Button disabled={!canEdit} onClick={() => change(draft => ({ ...draft, entries: [...draft.entries, { id: crypto.randomUUID(), song: { id: song.id, title: song.title, originalKey: song.originalKey || '', chordpro_content: song.chordpro_content || '' }, toKey: null }] }))}>{song.title}</Button></li>)}</ul>}
        <p>{t('connectedArrangements.searchHint')}</p>
      </Card></div>
    </div>
  </PageContainer>
}
