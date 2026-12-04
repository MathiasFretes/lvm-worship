import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  Text,
  TextInput,
  View
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { arrangementCatalogGenres, filterArrangementCatalog } from '@lavozmisionera/core/setlists/arrangementPicker'
import type { ArrangementVersion } from '@lavozmisionera/core/setlists/arrangementVersions'
import type { WorshipScope } from '@lavozmisionera/core/setlists/worshipExchange'
import { openServiceArrangementCatalog } from '../../lib/connectedWorship'
import { useKeyboardHeight } from '../../lib/useKeyboardHeight'
import { uuidv4 } from '../../lib/uuid'
import { useTheme } from '../../theme/ThemeProvider'
import Button from '../Button'

type Props = {
  visible: boolean
  scope: WorshipScope
  onClose(): void
  onAdd(version: ArrangementVersion, occurrenceId: string): Promise<void>
}

export default function ArrangementPickerSheet(props: Props) {
  return (
    <Modal visible={props.visible} onRequestClose={props.onClose}>
      {props.visible && <ArrangementPickerContent {...props} />}
    </Modal>
  )
}

function ArrangementPickerContent({ scope, onAdd, onClose }: Props) {
  const theme = useTheme()
  const { t } = useTranslation(['setlist', 'common'])
  const insets = useSafeAreaInsets()
  const keyboardHeight = useKeyboardHeight()
  const [rows, setRows] = useState<ArrangementVersion[]>([])
  const [versions, setVersions] = useState<ArrangementVersion[] | null>(null)
  const [selected, setSelected] = useState<ArrangementVersion | null>(null)
  const [query, setQuery] = useState('')
  const [preparation, setPreparation] = useState('')
  const [genre, setGenre] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState(0)
  const alive = useRef(false)
  const generation = useRef(0)
  const adding = useRef(false)
  const intent = useRef<{ version: string; id: string } | null>(null)
  const catalog = useRef<ReturnType<
    typeof openServiceArrangementCatalog
  > | null>(null)
  const errorKey = (error: unknown) => {
    const status = (error as { status?: number }).status
    return status === 401 || status === 403 || status === 404
      ? 'service.connected.noAccess'
      : status === 409
        ? 'service.arrangements.scopeChanged'
        : 'service.arrangements.loadError'
  }
  useEffect(() => {
    alive.current = true
    setPreparation(''); setGenre(''); setQuery('')
    const request = ++generation.current
    setLoading(true)
    setFailure('')
    setVersions(null)
    setSelected(null)
    try {
      const next = openServiceArrangementCatalog(scope, () => alive.current)
      catalog.current = next
      void next
        .list()
        .then((value) => {
          if (alive.current && generation.current === request) setRows(value)
        })
        .catch((error) => {
          if (alive.current && generation.current === request)
            setFailure(errorKey(error))
        })
        .finally(() => {
          if (alive.current && generation.current === request) setLoading(false)
        })
    } catch (error) {
      setFailure(errorKey(error))
      setLoading(false)
    }
    return () => {
      alive.current = false
      generation.current++
    }
  }, [scope, attempt])

  async function openVersions(row: ArrangementVersion) {
    if (!catalog.current || loading || adding.current) return
    const request = ++generation.current
    setLoading(true)
    setFailure('')
    setSelected(null)
    setVersions([])
    try {
      const values = await catalog.current.versions(row.id)
      if (alive.current && generation.current === request)
        setVersions(values.sort((a, b) => b.revision - a.revision))
    } catch (error) {
      if (alive.current && generation.current === request)
        setFailure(errorKey(error))
    } finally {
      if (alive.current && generation.current === request) setLoading(false)
    }
  }
  function back() {
    if (adding.current) return
    generation.current++
    setVersions(null)
    setSelected(null)
    setFailure('')
    setLoading(false)
  }
  async function confirm() {
    if (!selected || adding.current) return
    const key = `${selected.id}:${selected.revision}`
    if (intent.current?.version !== key)
      intent.current = { version: key, id: uuidv4() }
    adding.current = true
    setSaving(true)
    setFailure('')
    try {
      await onAdd(selected, intent.current.id)
      if (alive.current) onClose()
    } catch (error) {
      if (alive.current)
        setFailure(
          (error as { status?: number }).status === 403
            ? 'service.connected.noAccess'
            : 'service.storageError'
        )
    } finally {
      adding.current = false
      if (alive.current) setSaving(false)
    }
  }
  const ink = { color: theme.colors.ink }
  const secondary = { color: theme.colors.sec }
  const visible = filterArrangementCatalog(rows, query, preparation, genre)
  function filterOptions(label: string, values: string[], selected: string, choose: (value: string) => void, labels: (value: string) => string) {
    return <View style={{ gap: theme.spacing.sm }}>
      <Text accessibilityRole="header" style={secondary}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {values.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: selected === value }}
          onPress={() => choose(value)} style={{ padding: theme.spacing.md, borderRadius: theme.radii.md, backgroundColor: selected === value ? theme.colors.accent : theme.colors.surfaceAlt }}>
          <Text style={{ color: selected === value ? theme.colors.onAccent : theme.colors.ink }}>{labels(value)}</Text>
        </Pressable>)}
      </View>
    </View>
  }
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        paddingTop: insets.top
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: theme.spacing.lg,
          gap: theme.spacing.sm
        }}
      >
        <Text
          accessibilityRole="header"
          style={{ ...theme.typography.rowTitle, ...ink }}
        >
          {t('service.arrangements.title')}
        </Text>
        <Button
          title={t('common:close')}
          variant="secondary"
          fullWidth={false}
          onPress={onClose}
        />
      </View>
      <FlatList
        data={loading || failure ? [] : (versions ?? visible)}
        keyExtractor={(row) => `${row.id}:${row.revision}`}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom:
            Math.max(insets.bottom, keyboardHeight) + theme.spacing.lg,
          gap: theme.spacing.md
        }}
        ListHeaderComponent={
          <View
            style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.md }}
          >
            <Text selectable style={secondary}>
              {t('service.arrangements.hint')}
            </Text>
            {versions !== null && (
              <Button
                title={t('service.arrangements.back')}
                variant="secondary"
                disabled={saving}
                onPress={back}
              />
            )}
            {versions === null && (
              <>
              <TextInput
                accessibilityLabel={t('service.arrangements.search')}
                placeholder={t('service.arrangements.search')}
                placeholderTextColor={theme.colors.sec}
                value={query}
                onChangeText={setQuery}
                style={{
                  ...theme.typography.rowTitle,
                  color: theme.colors.ink,
                  backgroundColor: theme.colors.surfaceAlt,
                  padding: theme.spacing.md,
                  borderRadius: theme.radii.md
                }}
              />
              {filterOptions(t('service.arrangements.preparationFilter'), ['', 'new', 'rehearsed', 'assembled'], preparation, setPreparation,
                value => t(value ? `service.arrangements.${value}` : 'service.arrangements.all'))}
              {filterOptions(t('service.arrangements.genreFilter'), ['', ...arrangementCatalogGenres(rows)], genre, setGenre,
                value => value || t('service.arrangements.all'))}
              </>
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator
              accessibilityLabel={t('common:loading')}
              color={theme.colors.accent}
            />
          ) : !failure ? (
            <Text style={secondary}>
              {t(
                (query || preparation || genre) && versions === null
                  ? 'service.arrangements.noResults'
                  : 'service.arrangements.empty'
              )}
            </Text>
          ) : null
        }
        renderItem={({ item: row }) =>
          versions === null ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void openVersions(row)}
              style={{
                padding: theme.spacing.md,
                gap: theme.spacing.sm,
                backgroundColor: theme.colors.surfaceAlt,
                borderRadius: theme.radii.md
              }}
            >
              <Text selectable style={{ ...theme.typography.rowTitle, ...ink }}>
                {row.document.name}
              </Text>
              <Text selectable style={secondary}>
                {row.document.song.title} · {row.document.genre} ·{' '}
                {t(`service.arrangements.${row.document.preparation}`)}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              disabled={saving}
              accessibilityRole="radio"
              accessibilityState={{
                checked: selected?.revision === row.revision,
                disabled: saving
              }}
              onPress={() => {
                intent.current = null
                setSelected(row)
              }}
              style={{
                padding: theme.spacing.md,
                gap: theme.spacing.sm,
                backgroundColor: theme.colors.surfaceAlt,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor:
                  selected?.revision === row.revision
                    ? theme.colors.accent
                    : theme.colors.border
              }}
            >
              <Text selectable style={{ ...theme.typography.rowTitle, ...ink }}>
                {t('service.arrangements.version', {
                  name: row.document.name,
                  revision: row.revision
                })}
              </Text>
              <Text selectable style={secondary}>
                {row.document.song.key} ·{' '}
                {t(`service.arrangements.${row.document.preparation}`)}
              </Text>
            </Pressable>
          )
        }
        ListFooterComponent={
          <View style={{ gap: theme.spacing.md }}>
            {failure ? (
              <>
                <Text selectable accessibilityRole="alert" style={ink}>
                  {t(failure)}
                </Text>
                <Button
                  title={t('common:retry')}
                  variant="secondary"
                  disabled={saving}
                  onPress={() => setAttempt((value) => value + 1)}
                />
              </>
            ) : null}
            {selected && (
              <View style={{ gap: theme.spacing.sm }}>
                <Text
                  accessibilityRole="header"
                  style={{ ...theme.typography.rowTitle, ...ink }}
                >
                  {t('service.arrangements.preview')}
                </Text>
                <Text selectable style={ink}>
                  {selected.document.song.title} · {selected.document.song.key}
                </Text>
                {selected.document.song.sections
                  .slice(0, 2)
                  .map((section, index) => (
                    <View key={index} style={{ gap: theme.spacing.sm }}>
                      <Text selectable style={secondary}>
                        {section.label}
                      </Text>
                      {section.lines.slice(0, 3).map((line, n) => (
                        <View key={n}>
                          <Text
                            selectable
                            style={{ color: theme.colors.textAccent }}
                          >
                            {line.chords
                              .map((chord) => chord.symbol)
                              .join(' · ')}
                          </Text>
                          <Text selectable style={ink}>
                            {line.text}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}
                <Text selectable style={secondary}>
                  {t('service.arrangements.previewHint')}
                </Text>
                <Button
                  title={t('service.arrangements.add')}
                  disabled={saving || loading}
                  onPress={() => void confirm()}
                />
              </View>
            )}
          </View>
        }
      />
    </View>
  )
}
