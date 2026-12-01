import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import * as DocumentPicker from 'expo-document-picker'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { useTranslation } from 'react-i18next'
import { fetchPersonalSongs, fetchSongList } from '@lavozmisionera/core'
import { previewSongImport, type ImportBatch, type ImportRow } from '@lavozmisionera/core/songs/bulkImport'
import { useCurrentUser } from '../lib/currentUser'
import { openSongImport } from '../lib/songImport'
import { supabase, usesVpsBackend } from '../lib/supabase'
import { uuidv4 } from '../lib/uuid'
import Button from '../components/Button'
import Screen from '../components/Screen'
import SymbolIcon from '../components/SymbolIcon'
import { useTheme } from '../theme/ThemeProvider'

type Repository = ReturnType<typeof openSongImport>
type Candidate = { title: string; artist?: string | null; chordpro_content?: string | null }
type DisplayRow = { row: ImportRow; draftId?: string; saved?: boolean }

export default function BulkSongImportScreen() {
  const accountId = useCurrentUser()?.id || ''
  return <ImportContent key={accountId} accountId={accountId} />
}

function ImportContent({ accountId }: { accountId: string }) {
  const theme = useTheme()
  const router = useRouter()
  const { t } = useTranslation(['song', 'common'])
  const repository = useRef<Repository | null>(null)
  const flight = useRef(false)
  const [rows, setRows] = useState<ImportRow[]>([])
  const [batch, setBatch] = useState<ImportBatch | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [previewId, setPreviewId] = useState<number | null>(null)
  const [catalog, setCatalog] = useState<Candidate[]>([])
  const [catalogReady, setCatalogReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    let repo: Repository
    setLoading(true); setCatalogReady(false); setError('')
    try { repo = openSongImport(accountId, () => active); repository.current = repo }
    catch { setError('bulk.unavailable'); setLoading(false); return }
    void (async () => {
      try {
        const saved = await repo.read()
        if (active) setBatch(saved)
        const [published, personal] = await Promise.all([
          fetchSongList(supabase, { columns: 'id,title,artist,chordpro_content' }), fetchPersonalSongs(supabase),
        ])
        if (active) { setCatalog([...published, ...personal] as Candidate[]); setCatalogReady(true) }
      } catch { if (active) setError('bulk.loadFailed') }
      finally { if (active) setLoading(false) }
    })()
    return () => { active = false; if (repository.current === repo) repository.current = null }
  }, [accountId, attempt])
  async function task(action: (repo: Repository) => Promise<void>) {
    const repo = repository.current
    if (!repo || flight.current) return
    flight.current = true; setBusy(true); setError('')
    try { await action(repo) }
    catch (failure) {
      if (repository.current === repo) {
        const status = (failure as { status?: number }).status
        const key = (failure as Error).message
        setError(status === 401 ? 'bulk.sessionExpired' : status === 403 ? 'bulk.noAccess' : key.startsWith('bulk.') ? key : 'bulk.failed')
      }
    } finally { flight.current = false; if (repository.current === repo) setBusy(false) }
  }
  async function choose(repo: Repository) {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true })
    if (result.canceled || repository.current !== repo) return
    if (!result.assets.length || result.assets.length > 100) throw new Error('bulk.limits')
    const inputs: { name: string; text: string }[] = []
    let bytes = 0
    for (const asset of result.assets) {
      if (!/\.(json|chordpro|pro|cho|chord|cpr)$/i.test(asset.name)) throw new Error('bulk.fileType')
      const file = new File(asset.uri)
      bytes += Math.max(asset.size || 0, file.size)
      if (bytes > 2000000) throw new Error('bulk.limits')
      inputs.push({ name: asset.name, text: await file.text() })
      if (repository.current !== repo) return
    }
    const values = previewSongImport(inputs, catalog)
    if (repository.current !== repo) return
    setRows(values); setPreviewId(null); setSelected(new Set(values.filter(row => row.form && !row.duplicates.length).map(row => row.number)))
  }
  async function save(repo: Repository) {
    let current = batch || await repo.prepare(rows.filter(row => selected.has(row.number)))
    if (repository.current !== repo) return
    setBatch(current)
    current = await repo.run(value => { if (repository.current === repo) setBatch(value) })
    if (repository.current === repo) setBatch(current)
  }
  async function report(repo: Repository) {
    const current = await repo.read()
    if (!current || !await Sharing.isAvailableAsync()) throw new Error('bulk.shareFailed')
    const file = new File(Paths.cache, `LVM-import-report-${uuidv4()}.json`)
    file.create(); file.write(JSON.stringify(current, null, 2))
    try { if (repository.current === repo) await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json' }) }
    finally { if (file.exists) file.delete() }
  }
  function reset(discard: boolean) {
    void task(async repo => {
      if (discard) await repo.discard(); else await repo.clear()
      if (repository.current === repo) { setBatch(null); setRows([]); setSelected(new Set()); setAttempt(value => value + 1) }
    })
  }
  const display: DisplayRow[] = batch ? batch.items : rows.map(row => ({ row }))
  const ink = { color: theme.colors.ink }
  const secondary = { color: theme.colors.sec }
  return <Screen edges={['left', 'right', 'bottom']}>
    <Stack.Screen options={{ title: t('bulk.title'), headerShown: true }} />
    <FlatList data={display} keyExtractor={item => String(item.row.number)} contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
      ListHeaderComponent={<View style={{ gap: theme.spacing.md }}>
        <Text accessibilityRole="header" style={{ ...theme.typography.largeTitle, ...ink }}>{t('bulk.title')}</Text>
        <Text style={secondary}>{t('bulk.hint')}</Text><Text style={secondary}>{t('bulk.format')}</Text>
        {!batch && <Button title={t('bulk.choose')} disabled={busy || loading || !catalogReady || !usesVpsBackend} onPress={() => void task(choose)} />}
        {loading && <ActivityIndicator color={theme.colors.accent} />}
      </View>}
      renderItem={({ item: { row, saved, draftId } }) => <View style={{ padding: theme.spacing.md, gap: theme.spacing.sm, backgroundColor: theme.colors.surfaceAlt, borderRadius: theme.radii.md }}>
        {batch ? <Text style={{ ...theme.typography.rowTitle, ...ink }}>{row.number}. {row.form?.title}</Text>
          : <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected.has(row.number), disabled: !row.form || busy }} disabled={!row.form || busy}
              onPress={() => setSelected(current => { const next = new Set(current); if (next.has(row.number)) next.delete(row.number); else next.add(row.number); return next })}
              style={{ paddingVertical: theme.spacing.md, flexDirection: 'row', gap: theme.spacing.sm, alignItems: 'center' }}>
              <View style={{ padding: theme.spacing.sm, borderRadius: theme.radii.sm, backgroundColor: selected.has(row.number) ? theme.colors.accent : theme.colors.surface }}>
                <SymbolIcon name={selected.has(row.number) ? 'checkmark' : 'plus'} size={theme.typography.rowTitle.fontSize} color={selected.has(row.number) ? theme.colors.onAccent : theme.colors.sec} />
              </View>
              <Text style={{ ...theme.typography.rowTitle, ...ink, flex: 1 }}>{row.number}. {row.form?.title || row.name}</Text>
            </Pressable>}
        {!!row.errors.length && <Text accessibilityRole="alert" style={ink}>{t('bulk.rowErrors', { fields: row.errors.join(', ') })}</Text>}
        {!!row.duplicates.length && <Text style={secondary}>{t('bulk.duplicates', { titles: row.duplicates.join(', ') })}</Text>}
        {batch && <Text style={secondary}>{t(saved ? 'bulk.saved' : 'bulk.pending')}</Text>}
        {row.form && <Button title={t('bulk.preview')} variant="secondary" onPress={() => setPreviewId(previewId === row.number ? null : row.number)} />}
        {row.form && previewId === row.number && <>
          <Text style={secondary}>{row.form.artist} · {row.form.default_key} · {row.form.tags.join(', ')}</Text>
          <Text selectable style={ink}>{row.form.chordpro_content}</Text>
        </>}
        {saved && draftId && <Button title={t('bulk.open')} variant="secondary" disabled={busy} onPress={() => router.push({ pathname: '/viewer/[slug]', params: { slug: draftId, personalId: draftId, source: 'personal', title: row.form?.title || '' } })} />}
      </View>}
      ListFooterComponent={<View style={{ gap: theme.spacing.md }}>
        {!!error && <Text accessibilityRole="alert" style={ink}>{t(error)}</Text>}
        {error === 'bulk.loadFailed' && <Button title={t('bulk.reload')} variant="secondary" disabled={busy} onPress={() => setAttempt(value => value + 1)} />}
        {busy && <ActivityIndicator color={theme.colors.accent} />}
        <Button title={t(batch ? 'bulk.retry' : 'bulk.save')} disabled={busy || loading || (!batch && !selected.size) || !!batch?.items.every(item => item.saved)} onPress={() => void task(save)} />
        {!!batch && <Button title={t('bulk.report')} disabled={busy} variant="secondary" onPress={() => void task(report)} />}
        {batch?.items.every(item => item.saved) && <Button title={t('bulk.next')} disabled={busy} variant="secondary" onPress={() => reset(false)} />}
        {batch?.items.some(item => !item.saved) && <Button title={t('bulk.discard')} disabled={busy} variant="secondary" onPress={() => Alert.alert(t('bulk.discard'), t('bulk.discardWarning'), [
          { text: t('common:cancel'), style: 'cancel' }, { text: t('bulk.discard'), style: 'destructive', onPress: () => reset(true) },
        ])} />}
      </View>} />
  </Screen>
}
