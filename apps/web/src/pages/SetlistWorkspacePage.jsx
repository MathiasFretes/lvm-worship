import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { createSetlist, isVerseId, uniqueName, updateSetlist } from '@lavozmisionera/core'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useSetlistBuilder } from '../hooks/useSetlistBuilder'
import { useDraftSetlist, clearDraft } from '../hooks/useDraftSetlist'
import { usePersonalSetlists } from '../hooks/usePersonalSetlists'
import { useChordStyle } from '../hooks/useSettings'
import { useIsMobile } from '../hooks/useIsMobile'
import { showToast } from '../utils/app/toast'
import { transposeSymPrefer } from '../utils/chordpro'
import { parseChordProOrLegacy } from '@lavozmisionera/core/chordpro/parser'
import { buildServiceFromSetlist } from '../lvm/serviceAdapter'
import { buildWorshipPlanFromSetlist, parseWorshipContext } from '../lvm/worshipPlan'
import { localSongFromChordPro } from '../lvm/localSong'
import { decodeSet } from '../utils/setlists/setcode'
import { effectiveEntryKey } from '../utils/setlists/entries'
import { filterByTag, pickManyRandom, pickRandom } from '../utils/songs/quickActions'
import {
  resolveInitialSongLanguage,
  writeSongLanguagePreference,
} from '../utils/songs/songCatalog'
import PageContainer from '../components/layout/PageContainer'
import '../styles/setlist-workspace.css'
import { Button, Toolbar } from '../components/ui/layout-kit'
import MobilePaneTabs from '../components/ui/mobile/MobilePaneTabs'
import MobileActionSheet from '../components/ui/mobile/MobileActionSheet'
import { ListIcon, MediaIcon, PlusIcon, SearchIcon } from '../components/Icons'
import LvmSetlistsRail from '../features/setlist/LvmSetlistsRail'
import LvmSongPicker from '../features/setlist/LvmSongPicker'
import LvmSetlistEditor from '../features/setlist/LvmSetlistEditor'
import '../features/setlist/lvm-setlist.css'
import SetActions from '../features/setlist/SetActions'
import OfflineSetlists from '../features/setlist/OfflineSetlists'
import ConnectedServiceEntry from '../features/setlist/ConnectedServiceEntry'
import AnnexServiceWorkspace from '../features/setlist/AnnexServiceWorkspace'
import { sameServicePlan } from '../features/setlist/serviceDrafts'
import { downloadRehearsal } from '../features/setlist/offlineRehearsal'
import { prepareOfflineShell } from '../features/setlist/offlineShell'
import { offlineSetlists, notifyOfflineSetlists } from '../hooks/useOfflineSetlists'
import { grantOfflineAccess, offlineOwner } from '../utils/setlists/offlineAccess'
import { entriesFromOffline } from './worshipModeModel'
import AddVerseDialog from '../features/setlist/AddVerseDialog'
import PruneSetlistsModal from '../features/setlist/PruneSetlistsModal'
import ShortcutsDialog from '../features/setlist/ShortcutsDialog'
import { useSetlistKeymap } from '../features/setlist/useSetlistKeymap'
import {
  clearLegacyLocalSets,
  dismissLegacyLocalSets,
  readLegacyLocalSets,
} from '../features/setlist/legacyLocalSets'
import { usePptxAvailability } from '../features/setlist/usePptxAvailability'
import {
  bundlePptxZip,
  buildShareUrl,
  buildWorshipPath,
  combineSetPptx,
  exportSetPdf,
} from '../features/setlist/setlistExport'

// One page serves four routes:
//   /setlists          the workspace with nothing selected
//   /setlists/:id      a saved setlist (Supabase, autosaved)
//   /setlist           the signed-out draft (localStorage)
//   /setlist/:songIds  and /set/:code — a shared link, hydrated into the draft
//
// The saved and draft builders expose the same controller surface, so
// everything below the hook selection is identical for both.
function useController(setlistId, storageKey) {
  const saved = useSetlistBuilder(setlistId || '')
  const draft = useDraftSetlist({ storageKey })
  return setlistId ? saved : draft
}

function makeUuid() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  } catch {
    /* fall through */
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`
}

// "9/14 Worship", localized, de-duplicated against the names already in use —
// the same rule the mobile app uses so a set made on either client reads alike.
function defaultSetName(t, locale, existingNames) {
  const now = new Date()
  let date
  try {
    date = new Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric' }).format(now)
  } catch {
    date = `${now.getMonth() + 1}/${now.getDate()}`
  }
  return uniqueName(t('setlist.defaultName', { date }), existingNames)
}

const WORSHIP_CONTEXT_KEY = 'lvm.worship.context.v1'

function readWorshipContext() {
  try {
    const raw = localStorage.getItem(WORSHIP_CONTEXT_KEY)
    return raw ? parseWorshipContext(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

function downloadJson(value, filename) {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(value, null, 2)}\n`], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export default function SetlistWorkspaceRoute() {
  const { session, loading } = useAuth()
  const [params] = useSearchParams()
  const { id } = useParams()
  const { t } = useTranslation('common')
  const churchId = params.get('churchId')
  const serviceId = params.get('serviceId')
  const annexId = params.get('annexId')
  if (!id && (churchId || serviceId || annexId !== null)) {
    if (['churchId', 'serviceId', 'annexId'].some(key => params.getAll(key).length > 1)) return <PageContainer><p role="alert">{t('pages:mixer.restoreError')}</p></PageContainer>
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(churchId || '') || !serviceId || serviceId.length > 200) return <PageContainer><p role="alert">{t('pages:mixer.restoreError')}</p></PageContainer>
    const userId = session?.user?.id || offlineOwner()
    if (!userId && loading) return <PageContainer><p role="status">{t('loading')}</p></PageContainer>
    if (!userId) return <Navigate to={`/login?redirect=${encodeURIComponent(`/setlist?${params}`)}`} replace />
    if (annexId !== null) {
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(annexId)) return <PageContainer><p role="alert">{t('pages:mixer.restoreError')}</p></PageContainer>
      return <AnnexServiceWorkspace key={JSON.stringify([userId, churchId, serviceId, annexId])} userId={userId} churchId={churchId} serviceId={serviceId} annexId={annexId} />
    }
    return <ConnectedServiceEntry key={JSON.stringify([userId, churchId, serviceId])} userId={userId} churchId={churchId} serviceId={serviceId}>
      {connected => <SetlistWorkspacePage key={connected.draftKey} connected={connected} />}
    </ConnectedServiceEntry>
  }
  return <SetlistWorkspacePage />
}

function SetlistWorkspacePage({ connected }) {
  const { t, i18n } = useTranslation('pages')
  const { id: routeId, songIds: routeSongIds, code: routeCode } = useParams()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const serviceReturnTo = useMemo(() => {
    const candidate = searchParams.get('returnTo')
    if (!candidate) return ''
    try {
      const url = new URL(candidate)
      if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !['http:', 'https:'].includes(url.protocol)) return ''
      return url.toString()
    } catch {
      return ''
    }
  }, [searchParams])
  const navigate = useNavigate()
  const { isLoggedIn, session } = useAuth()
  const currentUser = useRef(session?.user?.id)
  currentUser.current = session?.user?.id
  const [offlineProgress, setOfflineProgress] = useState(null)
  const offlineDownload = useRef(null)
  useEffect(() => () => { offlineDownload.current?.abort() }, [routeId, session?.user?.id])
  const chordStyle = useChordStyle()
  const isMobile = useIsMobile()

  const controller = useController(routeId, connected?.draftKey)
  const { items, catalog, songs, songsLoading, songsError, retrySongs } = controller
  const downloadCurrentRehearsal = async () => {
    const ownerId = session?.user?.id
    if (!ownerId || offlineDownload.current || controller.loading) return
    const download = new AbortController()
    offlineDownload.current = download
    try {
      if (controller.entryCount !== items.length) throw new Error('Some setlist entries are unavailable')
      grantOfflineAccess(ownerId)
      setOfflineProgress({ done: 0, total: items.length })
      const setlist = await downloadRehearsal({
        id: routeId || 'local-draft', name: controller.name || t('setlist.untitledSet'),
        serviceDate: controller.serviceDate || null, updatedAt: controller.updatedAt || null,
        items: items.map(item => ({ ...item, notes: item.notes ?? null })),
      }, { client: supabase, catalog, signal: download.signal, onProgress: (done, total) => {
        if (!download.signal.aborted) setOfflineProgress({ done, total })
      } })
      entriesFromOffline(setlist)
      await prepareOfflineShell({ signal: download.signal })
      if (download.signal.aborted) return
      if (currentUser.current !== ownerId || offlineOwner() !== ownerId) return
      setOfflineProgress({ done: items.length, total: items.length, committing: true })
      await offlineSetlists.save(ownerId, setlist)
      if (currentUser.current !== ownerId || offlineOwner() !== ownerId) return
      notifyOfflineSetlists()
      showToast(t('mixer.saved'))
    } catch (error) {
      if (!download.signal.aborted && error?.name !== 'AbortError') showToast(t('mixer.saveError'))
    }
    finally {
      if (offlineDownload.current === download) {
        offlineDownload.current = null
        setOfflineProgress(null)
      }
    }
  }
  const sectionLabels = useMemo(() => {
    const labels = {}
    for (const song of songs) {
      if (!song.chordpro_content) continue
      try {
        labels[song.dbId || song.id] = parseChordProOrLegacy(song.chordpro_content).sections
          .filter((section) => section.lines.some((line) => line.lyrics.trim()))
          .map((section) => section.label || section.kind)
      } catch {
        labels[song.dbId || song.id] = []
      }
    }
    return labels
  }, [songs])
  const lists = usePersonalSetlists()

  const [selectedKey, setSelectedKey] = useState(null)
  const [query, setQuery] = useState('')
  const [communityOnly, setCommunityOnly] = useState(() => {
    try {
      return localStorage.getItem('pref:communityOnly') === '1'
    } catch {
      return false
    }
  })
  const [language, setLanguage] = useState(() =>
    resolveInitialSongLanguage(catalog.translationLanguages || catalog.allLanguages)
  )
  const [railsHidden, setRailsHidden] = useState({ setlists: false, library: false })
  const [mobileTab, setMobileTab] = useState('current')
  const [verseOpen, setVerseOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [pruneOpen, setPruneOpen] = useState(false)
  const [pruneBusy, setPruneBusy] = useState(false)
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false)
  const [renameSignal, setRenameSignal] = useState(0)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pptxProgress, setPptxProgress] = useState('')
  const [combineProgress, setCombineProgress] = useState('')
  // Sets left behind by the old localStorage builder, offered for a one-time
  // import rather than dropped on the floor.
  const [legacySets, setLegacySets] = useState(() => readLegacyLocalSets())
  const [legacyBusy, setLegacyBusy] = useState(false)
  const [importedContext, setWorshipContext] = useState(readWorshipContext)
  const worshipContext = connected ? connected.exchange?.context : importedContext
  useEffect(() => {
    if (!connected?.exchange?.context || controller.name) return
    controller.setName(connected.exchange.context.name)
    controller.setDate(connected.exchange.context.startsAt)
  }, [connected?.exchange?.context, controller])

  const connectedPlan = useMemo(() => {
    if (!connected || !worshipContext || !items.length) return null
    try { return buildWorshipPlanFromSetlist({ context: worshipContext, items, songs }) } catch { return null }
  }, [connected, worshipContext, items, songs])
  const connectedPlanConfirmed = sameServicePlan(connectedPlan, connected?.exchange?.plan)

  const verseCache = useRef(new Map())
  const searchRef = useRef(null)
  const hydratedFromRoute = useRef(false)
  const quickApplied = useRef(false)
  const addedFromViewer = useRef(null)

  useEffect(() => {
    const addition = location.state?.addSongToDraft
    if (routeId || routeCode || routeSongIds || !addition?.song?.id || addedFromViewer.current === location.key) return
    addedFromViewer.current = location.key
    controller.addSong(addition.song, { toKey: addition.toKey || null })
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [controller, location, navigate, routeCode, routeId, routeSongIds])

  useEffect(() => {
    try {
      localStorage.setItem('pref:communityOnly', communityOnly ? '1' : '0')
    } catch {
      /* preference is best-effort */
    }
  }, [communityOnly])

  const pptxMap = usePptxAvailability(items, catalog)
  const pptxCount = Object.keys(pptxMap).length

  // --- Hydrating a shared link into the draft -------------------------------
  // /setlist/<slugs>?toKeys= and /set/<code> are the URLs the mobile app's
  // deep-link import emits and parses. They land in the draft builder.
  useEffect(() => {
    if (routeId || hydratedFromRoute.current) return
    if (!songs.length) return

    if (routeCode) {
      const { entries, error } = decodeSet(songs, routeCode)
      if (error) {
        showToast(error)
        navigate('/setlist', { replace: true })
        return
      }
      hydratedFromRoute.current = true
      controller.replaceEntries(entries.map((e) => ({ songId: e.id, toKey: e.toKey || null })))
      navigate('/setlist', { replace: true })
      return
    }

    if (routeSongIds) {
      hydratedFromRoute.current = true
      const ids = routeSongIds.split(',').map((s) => decodeURIComponent(s)).filter(Boolean)
      const keys = (searchParams.get('toKeys') || '')
        .split(',')
        .map((s) => decodeURIComponent(s))
      controller.replaceEntries(
        ids.map((songId, i) => ({ songId, toKey: keys[i] || null }))
      )
    }
  }, [routeId, routeCode, routeSongIds, songs, searchParams, controller, navigate])

  // Home's quick-action cards hand a recipe over in navigation state.
  useEffect(() => {
    const key = location.state?.quickAction
    if (!key || quickApplied.current || !songs.length) return
    quickApplied.current = true
    const entries = buildQuickActionSet(key, songs)
    if (entries.length) {
      controller.replaceEntries(entries.map((s) => ({ songId: s.id, toKey: s.originalKey || null })))
    }
  }, [location.state, songs, controller])

  // --- Derived -------------------------------------------------------------
  const selectedIds = useMemo(() => new Set(items.map((i) => i.songId)), [items])
  const worshipPath = useMemo(() => buildWorshipPath(items, routeId), [items, routeId])

  // --- Set mutations -------------------------------------------------------
  const moveBy = useCallback(
    (entryKey, delta) => {
      const index = items.findIndex((i) => i.entryKey === entryKey)
      const target = items[index + delta]
      if (!target) return
      controller.moveEntry(entryKey, target.entryKey)
    },
    [items, controller]
  )

  const transposeEntry = useCallback(
    (entryKey, step) => {
      const item = items.find((i) => i.entryKey === entryKey)
      if (!item || item.song.verse) return
      const from = effectiveEntryKey(item) || 'C'
      const preferFlat = /b/.test(String(item.song.default_key || ''))
      controller.setKeyFor(entryKey, transposeSymPrefer(from, step, preferFlat))
    },
    [items, controller]
  )

  const transposeSet = useCallback(
    (step) => {
      for (const item of items) {
        if (item.song.verse) continue
        const from = effectiveEntryKey(item) || 'C'
        const preferFlat = /b/.test(String(item.song.default_key || ''))
        controller.setKeyFor(item.entryKey, transposeSymPrefer(from, step, preferFlat))
      }
    },
    [items, controller]
  )

  const resetKeys = useCallback(() => {
    for (const item of items) controller.setKeyFor(item.entryKey, null)
  }, [items, controller])

  useSetlistKeymap({
    enabled: !verseOpen && !shortcutsOpen && !pruneOpen,
    items,
    selectedKey,
    onSelect: setSelectedKey,
    onMoveBy: moveBy,
    onRemove: controller.removeEntry,
    onTranspose: transposeEntry,
    onFocusSearch: () => {
      setMobileTab('add')
      searchRef.current?.focus()
      searchRef.current?.select()
    },
    onRename: () => setRenameSignal((n) => n + 1),
    onWorship: () => navigate(worshipPath),
    onShortcuts: () => setShortcutsOpen(true),
  })

  // --- Setlist lifecycle ---------------------------------------------------
  async function onCreate() {
    if (!isLoggedIn) {
      showToast(t('setlist.signInToSaveToast'))
      return
    }
    if (lists.atLimit) {
      setPruneOpen(true)
      return
    }
    // Optimistic: mint the id, show the set immediately, insert in the
    // background. The builder retries its first fetch to cover the in-flight
    // INSERT.
    const id = makeUuid()
    const name = defaultSetName(t, i18n.language, lists.setlists.map((s) => s.name))
    lists.addOptimistic(id, name)
    navigate(`/setlists/${id}`)
    try {
      await lists.create({ id, name })
    } catch (err) {
      lists.dropOptimistic(id)
      if (String(err?.message || '').includes('PERSONAL_SETLIST_LIMIT_REACHED')) {
        navigate('/setlists')
        setPruneOpen(true)
      } else {
        console.error('[SetlistWorkspace] create:', err)
        showToast(t('setlist.failedSave'))
      }
    }
  }

  async function onDeleteCurrent() {
    if (!routeId) return
    if (!window.confirm(t('setlist.deleteConfirm', { name: controller.name }))) return
    try {
      await controller.deleteSet()
      lists.dropOptimistic(routeId)
      showToast(t('setlist.setlistDeleted'))
      navigate('/setlists')
    } catch (err) {
      console.error('[SetlistWorkspace] delete:', err)
      showToast(t('setlist.failedDelete'))
    }
  }

  async function onDuplicateCurrent(id) {
    try {
      const copy = await lists.duplicate(id || routeId)
      if (copy?.id) navigate(`/setlists/${copy.id}`)
    } catch (err) {
      if (String(err?.message || '').includes('PERSONAL_SETLIST_LIMIT_REACHED')) {
        setPruneOpen(true)
        return
      }
      console.error('[SetlistWorkspace] duplicate:', err)
      showToast(t('setlist.failedSave'))
    }
  }

  // Promote the signed-out draft into a real setlist.
  async function onSaveDraft() {
    if (!isLoggedIn) {
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    if (lists.atLimit) {
      setPruneOpen(true)
      return
    }
    try {
      const name =
        controller.name.trim() ||
        defaultSetName(t, i18n.language, lists.setlists.map((s) => s.name))
      const created = await createSetlist(supabase, { name })
      await updateSetlist(supabase, created.id, {
        name,
        serviceDate: null,
        songs: items.map((item) => ({
          id: isVerseId(item.songId)
            ? item.songId
            : catalog.byId.get(item.song.slug)?.dbId || item.songId,
          toKey: item.toKey,
        })),
      })
      clearDraft(connected?.draftKey)
      controller.reset?.()
      await lists.refresh()
      showToast(t('setlist.setlistSaved'))
      navigate(`/setlists/${created.id}`)
    } catch (err) {
      if (String(err?.message || '').includes('PERSONAL_SETLIST_LIMIT_REACHED')) {
        setPruneOpen(true)
        return
      }
      console.error('[SetlistWorkspace] promote draft:', err)
      showToast(t('setlist.failedSave'))
    }
  }

  async function onImportLegacy() {
    if (legacyBusy) return
    setLegacyBusy(true)
    try {
      for (const set of legacySets) {
        const created = await createSetlist(supabase, { name: set.name || 'Imported setlist' })
        if (!set.items.length) continue
        await updateSetlist(supabase, created.id, {
          name: created.name,
          serviceDate: null,
          // The old store kept catalog slugs; setlist_songs wants uuids.
          songs: set.items
            .map((i) => {
              if (isVerseId(i.id)) return { id: i.id, toKey: i.toKey || null }
              const song = catalog.byId.get(i.id)
              return song?.dbId ? { id: song.dbId, toKey: i.toKey || null } : null
            })
            .filter(Boolean),
        })
      }
      clearLegacyLocalSets()
      setLegacySets([])
      await lists.refresh()
      showToast(t('setlist.legacyImported', { count: legacySets.length }))
    } catch (err) {
      console.error('[SetlistWorkspace] import legacy sets:', err)
      showToast(t('setlist.legacyFailed'))
    } finally {
      setLegacyBusy(false)
    }
  }

  // --- Exports -------------------------------------------------------------
  async function onPdf() {
    setPdfBusy(true)
    try {
      await exportSetPdf(items, catalog, {
        chordStyle,
        t,
        onMessage: showToast,
        verseCache: verseCache.current,
      })
    } finally {
      setPdfBusy(false)
    }
  }

  async function onShare() {
    try {
      await navigator.clipboard.writeText(buildShareUrl(items))
      showToast(t('setlist.linkCopied'))
    } catch {
      showToast(t('setlist.failedCopy'))
    }
  }

  async function onBundlePptx() {
    if (combineProgress || pptxProgress) return
    await bundlePptxZip(items, catalog, pptxMap, {
      t,
      onProgress: setPptxProgress,
      onMessage: showToast,
    })
  }

  async function onCombinePptx() {
    if (combineProgress || pptxProgress) return
    setCombineProgress(t('setlist.combining'))
    try {
      await combineSetPptx(items, catalog, pptxMap, controller.name, { t, onMessage: showToast })
    } catch (err) {
      console.error('[SetlistWorkspace] combine pptx:', err)
      showToast(t('setlist.failedCombine'))
    } finally {
      setCombineProgress('')
    }
  }

  function onServiceDate() {
    const next = window.prompt(t('setlist.fieldServiceDate'), controller.serviceDate || '')
    if (next === null) return
    controller.setDate(next.trim() || null)
  }

  function onExportService() {
    try {
      const service = buildServiceFromSetlist({
        id: controller.setlistId,
        name: controller.name,
        serviceDate: controller.serviceDate,
        items,
        songs,
      })
      const url = URL.createObjectURL(new Blob([`${JSON.stringify(service, null, 2)}\n`], { type: 'application/json' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${service.id}.json`
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 0)
    } catch (error) {
      showToast(error.message)
    }
  }

  async function onImportContext(file) {
    try {
      const context = parseWorshipContext(JSON.parse(await file.text()))
      if (worshipContext?.serviceId !== context.serviceId) controller.replaceEntries([])
      localStorage.setItem(WORSHIP_CONTEXT_KEY, JSON.stringify(context))
      setWorshipContext(context)
      controller.setName(context.name)
      controller.setDate(context.startsAt)
      showToast(t('setlist.platformContextOpened'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'No se pudo abrir el contexto')
    }
  }

  function onExportWorshipPlan() {
    try {
      const plan = buildWorshipPlanFromSetlist({ context: worshipContext, items, songs })
      downloadJson(plan, `${plan.serviceId}-worship-plan.json`)
      showToast(t('setlist.planDownloaded'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'No se pudo exportar el repertorio')
    }
  }

  async function onImportLocalSongs(files) {
    try {
      const songs = await Promise.all([...files].map(async (file) => localSongFromChordPro(file.name, await file.text(), `local-${makeUuid()}`)))
      songs.forEach((song) => controller.toggleSong(song))
      showToast(t('setlist.localSongsAdded', { count: songs.length }))
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'No se pudieron agregar las canciones')
    }
  }

  // --- Render --------------------------------------------------------------
  const actions = (
    <SetActions
      items={items}
      onDownloadRehearsal={isLoggedIn ? downloadCurrentRehearsal : undefined}
      offlineProgress={offlineProgress}
      worshipPath={worshipPath}
      pptxCount={pptxCount}
      busy={pdfBusy}
      pptxProgress={pptxProgress}
      combineProgress={combineProgress}
      persisted={!!routeId}
      onShare={onShare}
      onPdf={onPdf}
      onCombinePptx={onCombinePptx}
      onBundlePptx={onBundlePptx}
      onRename={() => setRenameSignal((n) => n + 1)}
      onDuplicate={() => onDuplicateCurrent()}
      onDelete={onDeleteCurrent}
      onTransposeSet={transposeSet}
      onResetKeys={resetKeys}
      onServiceDate={onServiceDate}
      onExportService={onExportService}
      onImportContext={!routeId && !connected ? onImportContext : undefined}
      onExportWorshipPlan={!routeId && worshipContext ? onExportWorshipPlan : undefined}
    />
  )

  const noSelection = !routeId && location.pathname === '/setlists'

  const centre = (
    <div className="lvm-set-main">
      {connected && <section className="lvm-service-handoff" aria-label="LVM Service">
        <div><strong>{worshipContext ? t('setlist.preparingForService', { name: worshipContext.title }) : t('setlist.importPlatformContext')}</strong>
          {connected.error && <p role="alert">{connected.error}</p>}
          {controller.saveFailed && <p role="alert">{t('mixer.saveError')}</p>}
          {connected.pending && <p role="status">{t('setlist.savedOnDevice')}</p>}
          {connected.saved && connectedPlanConfirmed && <p role="status">{t('setlist.setlistSaved')}</p>}
        </div>
        <Toolbar>
          {connected.exchange?.plan && <Button variant="secondary" disabled={connected.busy || connected.pending} onClick={connected.openRemote}>{t('common:edit')}: {t('setlist.platformRepertoire')}</Button>}
          <Button variant="secondary" disabled={connected.busy || connected.pending} onClick={() => { void connected.refresh() }}>{t('setlist.importPlatformContext')}</Button>
          <Button variant="primary" disabled={connected.busy || controller.saveFailed || !connected.exchange?.canPrepare || !items.length} onClick={() => {
            try {
              if (session?.user?.id) grantOfflineAccess(session.user.id)
              void connected.submit(buildWorshipPlanFromSetlist({ context: worshipContext, items, songs }))
            } catch (error) { showToast(error.message) }
          }}>{t('common:save')}</Button>
          {connected.pending && <Button variant="secondary" disabled={connected.busy} onClick={connected.cancelPending}>{t('common:cancel')}</Button>}
          <a href={`/service/services/${encodeURIComponent(worshipContext?.serviceId || searchParams.get('serviceId'))}?churchId=${encodeURIComponent(searchParams.get('churchId'))}`}>{t('setlist.returnToService')}</a>
        </Toolbar>
      </section>}
      {!connected && !routeId && worshipContext && (
        <div className="lvm-service-handoff" role="status">
          <div>
            <strong>{t('setlist.preparingForService', { name: worshipContext.title })}</strong>
            <span>{t('setlist.finishForService')}</span>
          </div>
          {serviceReturnTo && (
            <a href={serviceReturnTo} rel="noopener noreferrer">
              {t('setlist.returnToService')}
            </a>
          )}
        </div>
      )}
      {controller.loadFailed ? (
        <div className="lvm-set-notice">
          <h1 className="lvm-set-heading">{t('setlist.title')}</h1>
          <p>{t('setlist.failedLoad')}</p>
          <Button variant="primary" onClick={controller.retryLoad}>
            {t('setlist.retry')}
          </Button>
        </div>
      ) : controller.notFound ? (
        <div className="lvm-set-notice">
          <h1 className="lvm-set-heading">{t('setlist.title')}</h1>
          <p>{t('setlist.setNotFound')}</p>
          <Button as={Link} to="/setlists" variant="secondary">
            {t('setlist.backToSets')}
          </Button>
        </div>
      ) : noSelection ? (
        <div className="lvm-set-notice">
          <h1 className="lvm-set-heading">{t('setlist.title')}</h1>
          <p>{t('setlist.pickASet')}</p>
          <Button variant="primary" iconLeft={<PlusIcon />} onClick={onCreate}>
            {t('setlist.newSet')}
          </Button>
        </div>
      ) : (
        <>
          <LvmSetlistEditor
            name={controller.name}
            items={items}
            selectedKey={selectedKey}
            onSelect={setSelectedKey}
            saving={controller.saving}
            saveFailed={controller.saveFailed}
            persisted={!!routeId}
            renameSignal={renameSignal}
            onRename={(next) => {
              controller.setName(next)
              if (routeId) lists.rename(routeId, next)
            }}
            onMoveBy={moveBy}
            onRemove={controller.removeEntry}
            onDuplicate={controller.duplicateEntry}
            onKeyChange={controller.setKeyFor}
            onArrangementChange={!routeId ? controller.setSectionOrderFor : undefined}
            sectionLabels={sectionLabels}
            onAddVerse={() => setVerseOpen(true)}
            onShortcuts={() => setShortcutsOpen(true)}
          />
        </>
      )}
    </div>
  )

  const setlistsRail = (
    <LvmSetlistsRail
      setlists={lists.setlists}
      loading={lists.loading}
      error={lists.error}
      currentId={routeId}
      limit={lists.limit}
      atLimit={lists.atLimit}
      isLoggedIn={isLoggedIn}
      onOpen={(id) => navigate(`/setlists/${id}`)}
      onCreate={onCreate}
      onRename={async (id, name) => {
        lists.rename(id, name)
        if (id === routeId) controller.setName(name)
        else {
          try {
            const target = lists.setlists.find((s) => s.id === id)
            await updateSetlist(supabase, id, {
              name,
              serviceDate: target?.service_date || null,
              // Renaming from the rail must not touch the set's songs, and
              // updateSetlist wipes and re-inserts them — so re-send what is
              // stored rather than an empty list.
              songs: await fetchEntriesForRename(id),
            })
          } catch (err) {
            console.error('[SetlistWorkspace] rename:', err)
            showToast(t('setlist.failedSave'))
            await lists.refresh()
          }
        }
      }}
      onDuplicate={onDuplicateCurrent}
      onDelete={async (id) => {
        try {
          await lists.remove(id)
          showToast(t('setlist.setlistDeleted'))
          if (id === routeId) navigate('/setlists')
        } catch (err) {
          console.error('[SetlistWorkspace] delete:', err)
          showToast(t('setlist.failedDelete'))
        }
      }}
      onRetry={lists.refresh}
    />
  )

  const libraryRail = (
    <LvmSongPicker
      catalog={catalog}
      songsLoading={songsLoading}
      songsError={songsError}
      onRetrySongs={retrySongs}
      query={query}
      onQuery={setQuery}
      communityOnly={communityOnly}
      onCommunityOnly={setCommunityOnly}
      language={language}
      onLanguage={(code) => {
        setLanguage(code)
        writeSongLanguagePreference(code)
      }}
      selectedIds={selectedIds}
      onAdd={controller.addSong}
      searchRef={searchRef}
    />
  )

  return (
    <PageContainer className="is-setlist-workspace">
      <Toolbar className="lvm-set-bar">
        {!isMobile ? (
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('setlist.toggleSetlists')}
            aria-pressed={!railsHidden.setlists}
            iconLeft={<ListIcon />}
            onClick={() => setRailsHidden((r) => ({ ...r, setlists: !r.setlists }))}
          />
        ) : null}
        {/* apps/web/AGENTS.md: on mobile the export actions belong in the sheet,
            not as individual buttons in the bar. */}
        {!isMobile ? <div className="lvm-set-bar-actions">{actions}</div> : null}
        {!isMobile ? (
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('setlist.toggleLibrary')}
            aria-pressed={!railsHidden.library}
            iconLeft={<SearchIcon />}
            onClick={() => setRailsHidden((r) => ({ ...r, library: !r.library }))}
          />
        ) : null}
        {isMobile ? (
          <div className="lvm-set-bar-actions">
            <Button
              variant="primary"
              size="sm"
              as={Link}
              to={worshipPath}
              iconLeft={<MediaIcon />}
              title={t('setlist.worshipModeTooltip')}
            >
              {t('setlist.worshipMode')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setMobileActionsOpen(true)}>
              {t('setlist.moreActions')}
            </Button>
          </div>
        ) : null}
      </Toolbar>

      {offlineProgress ? <>
        <p role="status">{t('mixer.saving')} {offlineProgress.done}/{offlineProgress.total}</p>
        {!offlineProgress.committing ? <Button variant="secondary" onClick={() => offlineDownload.current?.abort()}>{t('setlist.cancelOfflinePreparation')}</Button> : null}
      </> : null}
      <OfflineSetlists />

      {legacySets.length > 0 ? (
        <div className="lvm-draft-banner">
          <strong>{t('setlist.legacyTitle', { count: legacySets.length })}</strong>
          {isLoggedIn ? null : <span>{t('setlist.legacySignedOut')}</span>}
          {isLoggedIn ? (
            <Button size="sm" variant="primary" loading={legacyBusy} onClick={onImportLegacy}>
              {t('setlist.legacyImport')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              dismissLegacyLocalSets()
              setLegacySets([])
            }}
          >
            {t('setlist.legacyDismiss')}
          </Button>
        </div>
      ) : null}

      {!connected && !routeId && !isLoggedIn ? (
        <div className="lvm-draft-banner">
          <strong>{t('setlist.draftTitle')}</strong>
          <span>{t('setlist.draftBody')}</span>
          <Button size="sm" variant="primary" onClick={onSaveDraft}>
            {t('setlist.saveToMySetlists')}
          </Button>
        </div>
      ) : null}
      {!routeId && worshipContext ? (
        <div className="lvm-draft-banner">
          <strong>{worshipContext.title}</strong>
          <span>{t('setlist.platformRepertoire')} · {new Date(worshipContext.startsAt).toLocaleString(i18n.language)}</span>
          <label className="lvm-btn lvm-btn--secondary lvm-btn--sm">
            {t('setlist.addLocalChordPro')}
            <input type="file" accept=".chordpro,.cho,.pro,.txt,text/plain" multiple hidden onChange={(event) => {
              if (event.target.files?.length) void onImportLocalSongs(event.target.files)
              event.target.value = ''
            }} />
          </label>
        </div>
      ) : null}
      {!connected && !routeId && isLoggedIn && items.length > 0 ? (
        <div className="lvm-draft-banner">
          <strong>{t('setlist.draftTitle')}</strong>
          <Button size="sm" variant="primary" onClick={onSaveDraft}>
            {t('setlist.saveToMySetlists')}
          </Button>
        </div>
      ) : null}

      {isMobile ? (
        <MobilePaneTabs
          value={mobileTab === 'add' ? 'add' : 'current'}
          onChange={setMobileTab}
          addLabel={t('setlist.addSongsTab')}
          currentLabel={t('setlist.currentTab', { count: items.length })}
          savedLabel={isLoggedIn ? t('setlist.savedTab') : undefined}
        />
      ) : null}

      <div
        className={[
          'lvm-set-workspace',
          railsHidden.setlists ? 'is-setlists-hidden' : '',
          railsHidden.library ? 'is-library-hidden' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="lvm-set-col lvm-set-col--left" hidden={isMobile && mobileTab !== 'saved'}>
          {setlistsRail}
        </div>
        <div className="lvm-set-col lvm-set-col--mid" hidden={isMobile && mobileTab !== 'current'}>
          {centre}
        </div>
        <div className="lvm-set-col lvm-set-col--right" hidden={isMobile && mobileTab !== 'add'}>
          {libraryRail}
        </div>
      </div>

      <AddVerseDialog
        open={verseOpen}
        onClose={() => setVerseOpen(false)}
        onAdd={controller.addVerse}
        verseCache={verseCache.current}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <PruneSetlistsModal
        open={pruneOpen}
        setlists={lists.setlists}
        limit={lists.limit}
        busy={pruneBusy}
        onClose={() => setPruneOpen(false)}
        onDelete={async (ids) => {
          setPruneBusy(true)
          try {
            await lists.removeMany(ids)
            showToast(t('setlist.manageDeleted', { count: ids.length }))
            setPruneOpen(false)
          } catch (err) {
            console.error('[SetlistWorkspace] prune:', err)
            showToast(t('setlist.failedDelete'))
          } finally {
            setPruneBusy(false)
          }
        }}
      />
      <MobileActionSheet
        open={mobileActionsOpen}
        onClose={() => setMobileActionsOpen(false)}
        title={t('setlist.actionsTitle')}
      >
        <div className="lvm-mobile-actions">{actions}</div>
      </MobileActionSheet>
    </PageContainer>
  )
}

// Re-read a setlist's entries so a rail rename can round-trip them through
// updateSetlist's wipe-and-replace without dropping the songs.
async function fetchEntriesForRename(setlistId) {
  const { fetchSetlist } = await import('@lavozmisionera/core')
  const data = await fetchSetlist(supabase, setlistId)
  return (data?.entries || []).map((e) => ({ id: e.song_id, toKey: e.toKey, notes: e.notes ?? null }))
}

// The three recipes Home's quick-action cards can hand over.
function buildQuickActionSet(key, songs) {
  const used = new Set()
  const unique = (pool) => pool.filter((s) => s && !used.has(s.id))
  const take = (pool) => {
    const pick = unique(pool).length ? pickRandom(unique(pool)) : null
    if (pick) used.add(pick.id)
    return pick
  }

  if (key === 'threeSongFlow') {
    const slow = filterByTag(songs, 'SLOW')
    const fast = filterByTag(songs, 'FAST')
    const inKey = (k) => slow.filter((s) => (s?.originalKey || '').toUpperCase() === k)
    return [
      take(inKey('G')) || take(slow) || take(songs),
      take(fast) || take(songs),
      take(inKey('A')) || take(slow) || take(songs),
    ].filter(Boolean)
  }

  const pool =
    key === 'celebrationSet'
      ? filterByTag(songs, 'FAST')
      : filterByTag(songs, pickRandom(['CROSS', 'COMMITMENT', 'MISSION', 'MISSIONS', 'PRAISE', 'HYMN']))

  const out = pickManyRandom(pool, Math.min(4, pool.length)).filter(Boolean)
  out.forEach((s) => used.add(s.id))
  if (out.length < 4) {
    out.push(...pickManyRandom(unique(songs), Math.min(4 - out.length, Math.max(0, songs.length - out.length))))
  }
  return out.filter(Boolean).slice(0, 4)
}
