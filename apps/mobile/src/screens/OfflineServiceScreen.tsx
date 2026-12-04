import { useEffect, useRef, useState } from 'react'
import { Alert, AppState, ScrollView, Text, View } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import {
  serviceFromPackage,
  packageKey,
  type PackageContent,
  type PackageScope,
} from '@lavozmisionera/core/setlists/servicePackages'
import Screen from '../components/Screen'
import Card from '../components/Card'
import Button from '../components/Button'
import OfflinePackageSong from '../components/OfflinePackageSong'
import { useTheme } from '../theme/ThemeProvider'
import { useCurrentUser } from '../lib/currentUser'
import { useIsOnline } from '../lib/connectivity'
import { deviceApiRequest, usesVpsBackend } from '../lib/supabase'
import {
  nativeServicePackages,
  waitForNativePackageCleanup,
} from '../lib/servicePackages'
import { uuidv4 } from '../lib/uuid'
import type { LocalPackageEntry } from '../lib/nativeServicePackages'
import { coalescePackageRevalidation, createLatestPackageListing, type LatestPackageListing } from '../lib/latestPackageListing'
import { connectedWorshipRoute } from '../lib/connectedWorshipRoute'
import { openConnectedWorship } from '../lib/connectedWorship'
import { offlineWorshipEditorReady, prepareOfflineWorshipEditor } from '../lib/offlineWorshipEditor'
import { isConnectionFailure } from '../lib/connectedWorshipErrors'

type Named = { id: string; name: string; status?: string }
type Plan = { id: string; service: { title: string } }
export default function OfflineServiceScreen() {
  const owner = useCurrentUser()?.id
  const { t } = useTranslation('offline')
  if (!usesVpsBackend)
    return (
      <Screen>
        <Text>{t('packages.requiresVps')}</Text>
      </Screen>
    )
  return owner ? (
    <PackageReader key={owner} owner={owner} />
  ) : (
    <Screen>
      <Text>{t('packages.signIn')}</Text>
    </Screen>
  )
}
function PackageReader({ owner }: { owner: string }) {
  const theme = useTheme(),
    { t } = useTranslation('offline'),
    online = useIsOnline(),
    router = useRouter()
  const [saved, setSaved] = useState<PackageContent[]>([]),
    [content, setContent] = useState<PackageContent | null>(null)
  const [savedReady, setSavedReady] = useState(false)
  const [needsRevalidation, setNeedsRevalidation] = useState(false)
  const [localEntries, setLocalEntries] = useState<LocalPackageEntry[]>([])
  const [removing, setRemoving] = useState(false)
  const [selectionLoading, setSelectionLoading] = useState(false)
  const [editor, setEditor] = useState({ key: '', ready: false, preparing: false, failed: false })
  const [churches, setChurches] = useState<Named[]>([]),
    [annexes, setAnnexes] = useState<Named[]>([]),
    [plans, setPlans] = useState<Plan[]>([])
  const [church, setChurch] = useState(''),
    [annex, setAnnex] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState('')
  const controller = useRef<AbortController | null>(null),
    mounted = useRef(true),
    selection = useRef(0)
  const listing = useRef<LatestPackageListing | null>(null)
  if (!listing.current) listing.current = createLatestPackageListing<LocalPackageEntry, PackageContent>({
    inventory: async () => { await waitForNativePackageCleanup(); return nativeServicePackages.localEntries() },
    read: blocked => nativeServicePackages.list(blocked),
    isActive: () => mounted.current,
    onInventory: setLocalEntries,
    onContent: (rows, blocked) => { setSaved(rows); setSavedReady(true); setNeedsRevalidation(blocked) },
  })
  const body = {
      color: theme.colors.ink,
      fontSize: theme.typography.body.fontSize,
    },
    title = { ...body, fontWeight: '700' as const }
  async function list() {
    await listing.current!.refresh()
  }
  function failure(e: unknown) {
    if (!mounted.current || (e as Error).name === 'AbortError') return
    const status = (e as { status?: number }).status
    setError(
      t(
        (e as { requiresRevalidation?: boolean }).requiresRevalidation
          ? 'packages.revalidationRequired'
          : status === 401
          ? 'packages.sessionError'
          : status === 403 || status === 404
            ? 'packages.permissionError'
            : status === 409
              ? 'packages.conflictError'
              : (e as { kind?: string }).kind === 'storage'
                ? 'packages.storageError'
                : isConnectionFailure(e)
                  ? 'packages.connectionError'
                  : 'packages.error',
      ) + ((e as { cleanupFailed?: boolean }).cleanupFailed ? ` ${t('packages.error')}` : ''),
    )
  }
  async function request<T>(path: string, data?: unknown): Promise<T> {
    const response = await deviceApiRequest(path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-LVM-Account': owner },
      body: data === undefined ? undefined : JSON.stringify(data),
      cache: 'no-store',
    })
    if (!response.ok)
      throw Object.assign(new Error('Package request failed'), {
        status: response.status,
      })
    return response.json()
  }
  useEffect(() => {
    mounted.current = true
    void list().catch(failure)
    return () => {
      mounted.current = false
      listing.current?.invalidate()
      controller.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (!usesVpsBackend || !online) return
    let active = true
    void request<Named[]>('/api/data/rpc/list_churches', {})
      .then((rows) => {
        if (active) setChurches(rows.filter(row=>row.status!=='suspended'))
      })
      .catch(failure)
    return () => {
      active = false
    }
  }, [online])
  useEffect(() => {
    if (!content) { setEditor({ key: '', ready: false, preparing: false, failed: false }); return }
    const key = content.manifest.sha256
    const scope = connectedWorshipRoute(owner, content.manifest.scope)!
    const repo = openConnectedWorship(scope)
    let active = true
    setEditor({ key, ready: false, preparing: true, failed: false })
    void (async () => {
      try {
        const saved = online ? await prepareOfflineWorshipEditor(content, repo, uuidv4) : await repo.read()
        if (active) setEditor({ key, ready: offlineWorshipEditorReady(saved), preparing: false, failed: false })
      } catch {
        if (active) setEditor({ key, ready: false, preparing: false, failed: true })
      }
    })()
    return () => { active = false; repo.dispose() }
  }, [content?.manifest.sha256, online, owner])
  useEffect(() => {
    if (!content || !online || !usesVpsBackend) return
    const abort = new AbortController()
    const check = coalescePackageRevalidation(async () => {
      try {
        await nativeServicePackages.checkAccess(
          content.manifest.scope,
          abort.signal,
        )
        if (!abort.signal.aborted) await list()
      } catch (e) {
        if (abort.signal.aborted) return
        if ([401, 403, 404, 428].includes((e as { status?: number }).status || 0) || (e as { requiresRevalidation?: boolean }).requiresRevalidation) {
          setContent(null)
          try {
            await list()
          } catch (storageError) {
            failure(storageError)
            return
          }
        }
        failure(e)
      }
    }, () => !abort.signal.aborted)
    void check()
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check()
    })
    return () => {
      abort.abort()
      listener.remove()
    }
  }, [content?.manifest.sha256, online])
  async function selectChurch(id: string) {
    const current = ++selection.current
    setSelectionLoading(true)
    setChurch(id)
    setAnnex('')
    setAnnexes([])
    setPlans([])
    setContent(null)
    setError('')
    try {
      const rows = await request<Named[]>('/api/data/rpc/list_annexes', {
        p_church_id: id,
      })
      if (mounted.current && current === selection.current) setAnnexes(rows.filter(row=>row.status!=='suspended'))
    } catch (e) {
      if (current === selection.current) failure(e)
    } finally {
      if (mounted.current && current === selection.current) setSelectionLoading(false)
    }
  }
  async function selectAnnex(id: string) {
    const current = ++selection.current
    setSelectionLoading(true)
    setAnnex(id)
    setContent(null)
    setPlans([])
    setError('')
    try {
      const rows = await request<Plan[]>(`/api/churches/${church}/services`)
      const assigned = await Promise.all(
        rows.map(async (row) => ({
          row,
          binding: await request<{ annex_id: string } | null>(
            '/api/data/rpc/get_service_offline_settings',
            { p_church_id: church, p_service_id: row.id },
          ),
        })),
      )
      if (mounted.current && current === selection.current)
        setPlans(
          assigned.filter((x) => x.binding?.annex_id === id).map((x) => x.row),
        )
    } catch (e) {
      if (current === selection.current) failure(e)
    } finally {
      if (mounted.current && current === selection.current) setSelectionLoading(false)
    }
  }
  async function prepare(id: string) {
    if (busy || removing) return
    const abort = new AbortController()
    controller.current = abort
    setBusy(true)
    setError('')
    const scope: PackageScope = {
      userId: owner,
      churchId: church,
      annexId: annex,
      serviceId: id,
    }
    try {
      await waitForNativePackageCleanup()
      const value = await nativeServicePackages.prepare(
        scope,
        abort.signal,
        (done, total) => {
          if (mounted.current)
            setProgress(t('packages.progress', { done, total }))
        },
      )
      if (mounted.current) setContent(value)
      await list()
    } catch (e) {
      failure(e)
    } finally {
      if (mounted.current) {
        setBusy(false)
        setProgress('')
      }
      controller.current = null
    }
  }
  async function share() {
    if (!content) return
    let file: File | undefined
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('Unavailable')
      file = new File(Paths.cache, `Service-${uuidv4()}.json`)
      file.create()
      file.write(JSON.stringify(serviceFromPackage(content), null, 2))
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        UTI: 'public.json',
      })
    } catch (e) {
      failure(e)
    } finally {
      try { if (file?.exists) file.delete() } catch (e) { failure(e) }
    }
  }
  function confirmRemove(scope: PackageScope) {
    if (busy || removing) return
    Alert.alert(t('packages.removeLocalTitle'), t('packages.removeLocalMessage'), [
      { text: t('common:cancel'), style: 'cancel' },
      { text: t('packages.remove'), style: 'destructive', onPress: () => { void removeLocal(scope) } },
    ])
  }
  async function removeLocal(scope: PackageScope) {
    if (busy || removing) return
    ++selection.current
    setRemoving(true)
    setError('')
    try {
      await nativeServicePackages.remove(scope)
      if (mounted.current) {
        if (content && packageKey(content.manifest.scope) === packageKey(scope)) setContent(null)
        await list()
      }
    } catch (e) { failure(e) } finally {
      if (mounted.current) setRemoving(false)
    }
  }
  return (
    <Screen>
      <Stack.Screen options={{ title: t('packages.title') }} />
      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <Text style={title}>{t('packages.title')}</Text>
        <Text style={body}>{t('packages.limit')}</Text>
        {error ? (
          <Text accessibilityRole="alert" style={body}>
            {error}
          </Text>
        ) : null}
        <Text style={title}>{t('packages.saved')}</Text>
        {removing ? <Text accessibilityLiveRegion="polite" style={body}>{t('packages.removing')}</Text> : null}
        {needsRevalidation ? <Text accessibilityRole="alert" style={body}>{t('packages.revalidationRequired')}</Text> : null}
        {!savedReady ? (
          !error ? <Text accessibilityLiveRegion="polite" style={body}>{t('common:loading')}</Text> : null
        ) : !saved.length && !needsRevalidation ? (
          <Text style={body}>{t('packages.empty')}</Text>
        ) : (
          saved.map((row) => (
            <Button
              key={JSON.stringify(row.manifest.scope)}
              variant="secondary"
              disabled={busy || removing}
              title={`${row.manifest.service.title} · ${row.manifest.annexName || row.manifest.scope.annexId}`}
              onPress={() => {
                const current = ++selection.current
                setSelectionLoading(false)
                setContent(null)
                setError('')
                void nativeServicePackages
                  .read(row.manifest.scope)
                  .then((value) => {
                    if (mounted.current && selection.current === current)
                      setContent(value)
                  })
                  .catch(failure)
              }}
            />
          ))
        )}
        {localEntries.length ? <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
          <Text style={title}>{t('packages.storage')}</Text>
          <Text style={body}>{t('packages.storageSummary', { count: localEntries.length, size: Math.ceil(localEntries.reduce((sum, entry) => sum + entry.recordBytes, 0) / 1024) })}</Text>
          {localEntries.map(entry => <View key={packageKey(entry.scope)} style={{ gap: theme.spacing.sm }}>
            <Text style={body}>{t(`packages.localState.${entry.state}`)}</Text>
            <Text selectable style={body}>{entry.scope.serviceId}</Text>
            <Button title={t('packages.remove')} accessibilityLabel={t('packages.removeLocalLabel', { service: entry.scope.serviceId })} variant="secondary" disabled={busy || removing} onPress={() => confirmRemove(entry.scope)} />
          </View>)}
        </Card> : null}
        {!usesVpsBackend ? (
          <Text style={body}>{t('packages.requiresVps')}</Text>
        ) : online ? (
          <>
            <Text style={title}>{t('packages.chooseChurch')}</Text>
            {churches.map((row) => (
              <Button
                key={row.id}
                variant="secondary"
                title={`${church === row.id ? '✓ ' : ''}${row.name}`}
                disabled={busy || removing}
                onPress={() => void selectChurch(row.id)}
              />
            ))}
            {annexes.length ? (
              <Text style={title}>{t('packages.chooseAnnex')}</Text>
            ) : null}
            {annexes.map((row) => (
              <Button
                key={row.id}
                variant="secondary"
                title={`${annex === row.id ? '✓ ' : ''}${row.name}`}
                disabled={busy || removing}
                onPress={() => void selectAnnex(row.id)}
              />
            ))}
            {selectionLoading ? <Text accessibilityLiveRegion="polite" style={body}>{t('common:loading')}</Text> : null}
            {annex && !plans.length && !selectionLoading && !error ? (
              <Text style={body}>{t('packages.noPlans')}</Text>
            ) : null}
            {plans.map((row) => (
              <Button
                key={row.id}
                title={t('packages.download', { name: row.service.title })}
                disabled={busy || removing}
                onPress={() => void prepare(row.id)}
              />
            ))}
          </>
        ) : (
          <Text style={body}>{t('packages.offline')}</Text>
        )}
        {busy ? (
          <>
            <Text accessibilityLiveRegion="polite" style={body}>
              {progress}
            </Text>
            <Button
              title={t('packages.cancel')}
              onPress={() => controller.current?.abort()}
            />
          </>
        ) : null}
        {content ? (
          <Card style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
            <Text style={title}>{content.manifest.service.title}</Text>
            <Text style={body}>
              {t('packages.meta', {
                revision: content.manifest.serviceRevision,
                date: new Date(content.savedAt).toLocaleString(),
                size: Math.ceil(content.manifest.totalBytes / 1024),
              })}
            </Text>
            <Text style={body}>{content.manifest.rights.credit}</Text>
            {editor.key === content.manifest.sha256 && editor.preparing ? <Text accessibilityLiveRegion="polite" style={body}>{t('packages.editorPreparing')}</Text> : null}
            {editor.key === content.manifest.sha256 && editor.ready ? <Button
              title={t('packages.openEditor')}
              variant="secondary"
              disabled={busy || removing}
              onPress={() => router.push({ pathname: '/setlist/service', params: { churchId: content.manifest.scope.churchId, annexId: content.manifest.scope.annexId, serviceId: content.manifest.scope.serviceId } })}
            /> : !editor.preparing ? <Text accessibilityRole={editor.failed ? 'alert' : undefined} style={body}>{t('packages.editorUnavailable')}</Text> : null}
            <Button
              title={t('packages.export')}
              onPress={() => void share()}
              disabled={busy || removing}
            />
            <Button
              title={t('packages.remove')}
              variant="secondary"
              disabled={busy || removing}
              onPress={() => confirmRemove(content.manifest.scope)}
            />
            {content.manifest.resources.map((descriptor) => {
              const item = content.resources[descriptor.sha256] as {
                kind: string
                song?: {
                  title: string
                  key: string
                  sections: {
                    label: string
                    lines: {
                      text: string
                      chords: { symbol: string; index: number }[]
                    }[]
                  }[]
                }
                sermon?: { title: string; body: string }
                scripture?: {
                  reference: string
                  version: string
                  text: string
                  source?: string
                }
                announcement?: { title: string; body: string }
              }
              if (item.song)
                return (
                  <OfflinePackageSong key={descriptor.id} song={item.song} />
                )
              const part = item.sermon || item.announcement
              return (
                <View key={descriptor.id}>
                  <Text style={title}>
                    {part?.title || item.scripture?.reference}
                  </Text>
                  <Text style={body}>{item.scripture?.version}</Text>
                  <Text selectable style={body}>
                    {part?.body || item.scripture?.text}
                  </Text>
                  <Text style={body}>{item.scripture?.source}</Text>
                </View>
              )
            })}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  )
}
