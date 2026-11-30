import { useEffect, useRef, useState } from 'react'
import { AppState, ScrollView, Text, View } from 'react-native'
import { Stack } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import {
  serviceFromPackage,
  type PackageContent,
  type PackageScope,
} from '@lavozmisionera/core/setlists/servicePackages'
import Screen from '../components/Screen'
import Card from '../components/Card'
import Button from '../components/Button'
import { useTheme } from '../theme/ThemeProvider'
import { useCurrentUser } from '../lib/currentUser'
import { useIsOnline } from '../lib/connectivity'
import { deviceApiRequest, usesVpsBackend } from '../lib/supabase'
import {
  nativeServicePackages,
  waitForNativePackageCleanup,
} from '../lib/servicePackages'
import { uuidv4 } from '../lib/uuid'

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
    online = useIsOnline()
  const [saved, setSaved] = useState<PackageContent[]>([]),
    [content, setContent] = useState<PackageContent | null>(null)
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
  const body = {
      color: theme.colors.ink,
      fontSize: theme.typography.body.fontSize,
    },
    title = { ...body, fontWeight: '700' as const }
  async function list() {
    await waitForNativePackageCleanup()
    const rows = await nativeServicePackages.list()
    if (mounted.current) setSaved(rows)
  }
  function failure(e: unknown) {
    if (!mounted.current || (e as Error).name === 'AbortError') return
    const status = (e as { status?: number }).status
    setError(
      t(
        status === 401
          ? 'packages.sessionError'
          : status === 403 || status === 404
            ? 'packages.permissionError'
            : status === 409
              ? 'packages.conflictError'
              : 'packages.error',
      ),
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
    if (!content || !online || !usesVpsBackend) return
    const abort = new AbortController()
    const check = async () => {
      try {
        await nativeServicePackages.checkAccess(
          content.manifest.scope,
          abort.signal,
        )
      } catch (e) {
        if (abort.signal.aborted) return
        if ([401, 403, 404].includes((e as { status?: number }).status || 0)) {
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
    }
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
    }
  }
  async function selectAnnex(id: string) {
    const current = ++selection.current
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
    }
  }
  async function prepare(id: string) {
    if (busy) return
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
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('Unavailable')
      const file = new File(Paths.cache, `Service-${uuidv4()}.json`)
      file.create()
      file.write(JSON.stringify(serviceFromPackage(content), null, 2))
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        UTI: 'public.json',
      })
    } catch (e) {
      failure(e)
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
        {!saved.length ? (
          <Text style={body}>{t('packages.empty')}</Text>
        ) : (
          saved.map((row) => (
            <Button
              key={JSON.stringify(row.manifest.scope)}
              variant="secondary"
              disabled={busy}
              title={`${row.manifest.service.title} · ${row.manifest.annexName || row.manifest.scope.annexId}`}
              onPress={() => {
                const current = ++selection.current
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
                disabled={busy}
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
                disabled={busy}
                onPress={() => void selectAnnex(row.id)}
              />
            ))}
            {annex && !plans.length ? (
              <Text style={body}>{t('packages.noPlans')}</Text>
            ) : null}
            {plans.map((row) => (
              <Button
                key={row.id}
                title={t('packages.download', { name: row.service.title })}
                disabled={busy}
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
            <Button
              title={t('packages.export')}
              onPress={() => void share()}
              disabled={busy}
            />
            <Button
              title={t('packages.remove')}
              variant="secondary"
              disabled={busy}
              onPress={() => {
                const scope = content.manifest.scope
                void nativeServicePackages
                  .remove(scope)
                  .then(async () => {
                    setContent(null)
                    await list()
                  })
                  .catch(failure)
              }}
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
                  <View key={descriptor.id}>
                    <Text style={title}>
                      {item.song.title} · {item.song.key}
                    </Text>
                    {item.song.sections.map((section, i) => (
                      <View key={i}>
                        <Text style={title}>{section.label}</Text>
                        {section.lines.map((line, j) => (
                          <NativeSongLine key={j} line={line} />
                        ))}
                      </View>
                    ))}
                  </View>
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
function NativeSongLine({
  line,
}: {
  line: { text: string; chords: { symbol: string; index: number }[] }
}) {
  const theme = useTheme(),
    chords = [...line.chords].sort((a, b) => a.index - b.index)
  const segments: { chord: string; text: string }[] = []
  if (!chords.length || chords[0].index > 0)
    segments.push({ chord: ' ', text: line.text.slice(0, chords[0]?.index) })
  chords.forEach((chord, i) =>
    segments.push({
      chord: chord.symbol,
      text: line.text.slice(
        chord.index,
        chords[i + 1]?.index ?? line.text.length,
      ),
    }),
  )
  return (
    <ScrollView horizontal>
      <View style={{ flexDirection: 'row' }}>
        {segments.map((segment, i) => (
          <View key={i}>
            <Text
              style={{
                color: theme.colors.ink,
                fontWeight: '700',
                fontSize: theme.typography.body.fontSize,
              }}
            >
              {segment.chord}
            </Text>
            <Text
              selectable
              style={{
                color: theme.colors.ink,
                fontSize: theme.typography.body.fontSize,
              }}
            >
              {segment.text || ' '}
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  )
}
