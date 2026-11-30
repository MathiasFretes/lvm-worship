import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Modal, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import type { NativeDraftPreview } from '@lavozmisionera/core/setlists/nativeDraftRecovery'
import type { ConnectedWorshipDraft, WorshipEntry, WorshipScope } from '@lavozmisionera/core/setlists/worshipExchange'
import { openNativeDraftRecovery } from '../../lib/connectedWorship'
import { useTheme } from '../../theme/ThemeProvider'
import Screen from '../Screen'
import Button from '../Button'

type Props = { scope: WorshipScope; context: ConnectedWorshipDraft['context']; onClose(): void; onRecover(entries: WorshipEntry[]): Promise<void> }

export default function NativeDraftRecoverySheet(props: Props) {
  return <RecoveryContent {...props} />
}

function RecoveryContent({ scope, context, onClose, onRecover }: Props) {
  const theme = useTheme()
  const { t } = useTranslation('setlist')
  const [preview, setPreview] = useState<NativeDraftPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const alive = useRef(false)
  const flight = useRef(false)
  const recovery = useRef<ReturnType<typeof openNativeDraftRecovery> | null>(null)
  useEffect(() => {
    alive.current = true
    recovery.current = openNativeDraftRecovery(scope, () => alive.current)
    return () => { alive.current = false; recovery.current = null }
  }, [scope])
  async function run(action: () => Promise<void>) {
    if (flight.current) return
    flight.current = true; setBusy(true); setFailure('')
    try { await action() }
    catch (error) {
      if (alive.current) {
        const message = (error as Error).message
        setFailure(['service.recovery.pending', 'service.recovery.changed', 'service.recovery.invalid'].includes(message) ? message : 'service.storageError')
      }
    } finally { flight.current = false; if (alive.current) setBusy(false) }
  }
  async function load(kind: NativeDraftPreview['kind']) {
    setPreview(null)
    const value = await recovery.current!.preview(kind, context)
    if (alive.current) { setPreview(value); if (!value) setFailure('service.recovery.empty') }
  }
  async function confirm() {
    if (!preview) return
    const entries = await recovery.current!.confirm(preview, context)
    if (!alive.current) return
    await onRecover(entries)
    if (alive.current) onClose()
  }
  return <Modal visible onRequestClose={() => { if (!flight.current) onClose() }}><Screen>
    <FlatList data={preview?.draft.entries || []} keyExtractor={entry => entry.id} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }} ListHeaderComponent={<View style={{ gap: theme.spacing.md }}>
      <Text accessibilityRole="header" style={{ ...theme.typography.largeTitle, color: theme.colors.ink }}>{t('service.recovery.title')}</Text>
      <Text style={{ color: theme.colors.sec }}>{t('service.recovery.description')}</Text>
      <Button title={t('service.recovery.manual')} variant="secondary" disabled={busy} onPress={() => void run(() => load('manual'))} />
      <Button title={t('service.recovery.connected')} variant="secondary" disabled={busy} onPress={() => void run(() => load('connected'))} />
      {preview && <Text accessibilityRole="header" style={{ ...theme.typography.rowTitle, color: theme.colors.ink }}>{preview.draft.context.name}</Text>}
      </View>} renderItem={({ item: entry, index }) => <View style={{ padding: theme.spacing.md, gap: theme.spacing.sm, backgroundColor: theme.colors.surfaceAlt, borderRadius: theme.radii.md }}>
          <Text style={{ color: theme.colors.ink }}>{index + 1}. {entry.song.title} · {entry.toKey || entry.song.originalKey}</Text>
          {!!entry.notes && <Text selectable style={{ color: theme.colors.sec }}>{entry.notes}</Text>}
        </View>} ListFooterComponent={<View style={{ gap: theme.spacing.md }}>
      {preview && <>
        <Text style={{ color: theme.colors.ink }}>{t('service.recovery.warning')}</Text>
        <Button title={t('service.recovery.confirm')} disabled={busy} onPress={() => void run(confirm)} />
      </>}
      {busy && <ActivityIndicator color={theme.colors.accent} />}
      {!!failure && <Text accessibilityRole="alert" style={{ color: theme.colors.ink }}>{t(failure)}</Text>}
      <Button title={t('service.recovery.close')} variant="secondary" disabled={busy} onPress={onClose} />
    </View>} />
  </Screen></Modal>
}
