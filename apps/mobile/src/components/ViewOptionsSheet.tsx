import { useState } from 'react'
import { Pressable, Switch, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import FormSheetShell from './FormSheetShell'
import SegmentedPill from './SegmentedPill'
import AccidentalToggle, { type Accidental } from './AccidentalToggle'
import type { ChordStyle } from './ChordChart'
import type { ColumnCount } from '../lib/columnCapacity'
import { useFormSheet } from '../lib/formSheetHost'
import { useTheme } from '../theme/ThemeProvider'
import { setChordReadingOption, useChordReading, type ChordReadingOptions } from '../lib/chordReading'
import ChordDiagramsPanel, { type DiagramContext } from './ChordDiagramsPanel'

// Re-export so existing screen imports (`from './ViewOptionsSheet'`) keep working.
export { type Accidental, defaultAccidental, resolvePreferFlat } from './AccidentalToggle'

// The viewer's "View options" sheet (••• button). Everything is
// controlled by the screen except for the shared, persisted reading options.
// Presented via the native formSheet route (src/lib/formSheetHost.ts): a
// bottom sheet on phones, a centered narrow form sheet on tablets.
// Relative degrees and simplification are separate persisted reading options;
// the absolute notation remains available for keys, capo and export labels.

export const FONT_SCALE_MIN = 0.8
export const FONT_SCALE_MAX = 1.6
export const FONT_SCALE_STEP = 0.1

function nextFontScale(current: number, direction: 1 | -1) {
  const stepped = Math.round((current + direction * FONT_SCALE_STEP) * 10) / 10
  return Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, stepped))
}

function OverlineLabel({ children, first }: { children: string; first?: boolean }) {
  const t = useTheme()
  return (
    <Text
      style={{
        fontSize: t.typography.overline.fontSize,
        fontWeight: t.typography.overline.fontWeight,
        letterSpacing: t.typography.overline.letterSpacing,
        textTransform: 'uppercase',
        color: t.colors.sec,
        marginTop: first ? 0 : t.spacing.xl,
        marginBottom: t.spacing.sm,
      }}
    >
      {children}
    </Text>
  )
}

type ViewOptionsProps = {
  diagramContext?: DiagramContext
  visible: boolean
  onClose: () => void
  // Chords + chord style are optional: the live-session follower on the LYRIC
  // tier has no chords to show, and a switch that can't do anything is worse
  // than no switch. Rendered only when the screen wires them.
  showChords?: boolean
  onShowChords?: (v: boolean) => void
  showSections: boolean
  onShowSections: (v: boolean) => void
  /** The scale currently in effect — auto-fit's pick, or the user's own. */
  fontScale: number
  /** True while auto-fit owns the size; the first A−/A+ tap hands it over. */
  fontAuto?: boolean
  onFontScale: (v: number) => void
  chordStyle?: ChordStyle
  onChordStyle?: (v: ChordStyle) => void
  // Accidental spelling (session-scoped). Optional — rendered only when wired.
  accidental?: Accidental
  onAccidental?: (v: Accidental) => void
  // Column ceiling (global preference). Optional — the screens wire it only
  // where more than one column is possible, so phones never see the toggle.
  columns?: ColumnCount
  onColumns?: (v: ColumnCount) => void
  /** How many columns this device/viewport can carry (2 or 3). */
  maxColumns?: ColumnCount
  // Optional "hide controls when idle" toggle — rendered only when the screen
  // wires it (Song Viewer + Setlist Performer).
  autoHide?: boolean
  onAutoHide?: (v: boolean) => void
  // Optional "keep screen awake" toggle — persisted shared preference, rendered
  // only when the screen wires it (Song Viewer + Setlist Performer).
  keepAwake?: boolean
  onKeepAwake?: (v: boolean) => void
}

export default function ViewOptionsSheet(props: ViewOptionsProps) {
  useFormSheet(props.visible, () => <ViewOptionsContent {...props} />, props.onClose)
  return null
}

function ViewOptionsContent({
  diagramContext,
  onClose,
  showChords,
  onShowChords,
  showSections,
  onShowSections,
  fontScale,
  fontAuto,
  onFontScale,
  chordStyle,
  onChordStyle,
  accidental,
  onAccidental,
  columns,
  onColumns,
  maxColumns,
  autoHide,
  onAutoHide,
  keepAwake,
  onKeepAwake,
}: ViewOptionsProps) {
  const t = useTheme()
  const { t: tx } = useTranslation('song')
  const [diagrams, setDiagrams] = useState(false)

  const stepFont = (dir: 1 | -1) => {
    onFontScale(nextFontScale(fontScale, dir))
  }
  const atMin = fontScale <= FONT_SCALE_MIN
  const atMax = fontScale >= FONT_SCALE_MAX

  // Every setting sits on the same row; only the first one in the sheet skips
  // the leading gap, and which row that is depends on what the screen wired.
  const row = (first?: boolean) => ({
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginTop: first ? 0 : t.spacing.xl,
  })

  if (diagrams && diagramContext) return <ChordDiagramsPanel {...diagramContext} onBack={() => setDiagrams(false)} />

  return (
    <FormSheetShell title={tx('viewer.viewOptions')} onAction={onClose}>
      <View style={{ padding: t.spacing.lg }}>
        {diagramContext && showChords ? <Pressable accessibilityRole="button" onPress={() => setDiagrams(true)} style={{ minHeight: 48, justifyContent: 'center', marginBottom: t.spacing.md }}>
          <Text style={{ ...t.typography.body, color: t.colors.textAccent }}>{tx('diagrams.title')}</Text>
        </Pressable> : null}
        {/* Show chords */}
        {onShowChords ? (
          <View style={row(true)}>
            <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.showChords')}</Text>
            <Switch
              value={!!showChords}
              onValueChange={onShowChords}
              trackColor={{ true: t.colors.accent }}
              accessibilityLabel={tx('viewOptions.showChords')}
            />
          </View>
        ) : null}

        {/* Section labels */}
        <View style={row(!onShowChords)}>
          <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.sectionLabels')}</Text>
          <Switch
            value={showSections}
            onValueChange={onShowSections}
            trackColor={{ true: t.colors.accent }}
            accessibilityLabel={tx('viewOptions.sectionLabels')}
          />
        </View>

        {/* Font size */}
        <View style={row()}>
          <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.fontSize')}</Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: t.colors.surfaceAlt,
              borderRadius: 12,
              padding: 3,
            }}
          >
            <Pressable
              onPress={() => stepFont(-1)}
              disabled={atMin}
              accessibilityRole="button"
              accessibilityLabel={tx('viewOptions.smallerFont')}
              accessibilityState={{ disabled: atMin }}
              style={{
                width: 40,
                height: 36,
                borderRadius: 9,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: atMin ? 0.35 : 1,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: t.colors.ink }}>A</Text>
            </Pressable>
            <Text
              style={{
                minWidth: 52,
                textAlign: 'center',
                fontSize: 13,
                fontWeight: '600',
                color: t.colors.sec,
              }}
            >
              {fontAuto
                ? tx('viewOptions.autoFontSize', { percent: Math.round(fontScale * 100) })
                : `${Math.round(fontScale * 100)}%`}
            </Text>
            <Pressable
              onPress={() => stepFont(1)}
              disabled={atMax}
              accessibilityRole="button"
              accessibilityLabel={tx('viewOptions.largerFont')}
              accessibilityState={{ disabled: atMax }}
              style={{
                width: 40,
                height: 36,
                borderRadius: 9,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: atMax ? 0.35 : 1,
              }}
            >
              <Text style={{ fontSize: 20, fontWeight: '700', color: t.colors.ink }}>A</Text>
            </Pressable>
          </View>
        </View>

        {/* Chord style — inline setting-value picker (content-sized pill).
            Rendered only when the screen wires it. */}
        {onChordStyle ? (
          <View style={row()}>
            <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.chordStyle')}</Text>
            <SegmentedPill<ChordStyle>
              options={[
                { value: 'letters', label: tx('viewOptions.letters') },
                { value: 'solfege', label: tx('viewOptions.solfege') },
              ]}
              value={chordStyle ?? 'letters'}
              onChange={onChordStyle}
            />
          </View>
        ) : null}

        {/* Accidentals — ♯/♭ spelling (session-scoped). Rendered only when the
            screen wires it. */}
        {onAccidental && accidental ? (
          <View style={row()}>
            <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.accidentals')}</Text>
            <AccidentalToggle value={accidental} onChange={onAccidental} />
          </View>
        ) : null}

        {onChordStyle ? <ChordReadingControls /> : null}

        {/* Columns — tablet-only layout ceiling, a global preference. The
            options run 1..maxColumns (2 on an iPad mini, 3 on larger tablets).
            It is a CEILING: auto-fit uses fewer columns when fewer give bigger
            text. Rendered only when the screen wires it. */}
        {onColumns && columns ? (
          <View style={row()}>
            <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.columns')}</Text>
            <SegmentedPill<ColumnCount>
              options={([1, 2, 3] as ColumnCount[])
                .filter((n) => n <= (maxColumns ?? 2))
                .map((n) => ({ value: n, label: String(n) }))}
              value={Math.min(columns, maxColumns ?? 2) as ColumnCount}
              onChange={onColumns}
            />
          </View>
        ) : null}

        {/* Screen preferences — persist across launches (unlike the options
            above). Each row renders only when the screen wires it. */}
        {onAutoHide || onKeepAwake ? <OverlineLabel>{tx('viewOptions.screen')}</OverlineLabel> : null}
        {onAutoHide ? (
          <View style={row(true)}>
            <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.hideControlsWhenIdle')}</Text>
            <Switch
              value={!!autoHide}
              onValueChange={onAutoHide}
              trackColor={{ true: t.colors.accent }}
              accessibilityLabel={tx('viewOptions.hideControlsWhenIdle')}
            />
          </View>
        ) : null}
        {onKeepAwake ? (
          <View style={row(!onAutoHide)}>
            <Text style={{ fontSize: 16, color: t.colors.ink }}>{tx('viewOptions.keepScreenAwake')}</Text>
            <Switch
              value={!!keepAwake}
              onValueChange={onKeepAwake}
              trackColor={{ true: t.colors.accent }}
              accessibilityLabel={tx('viewOptions.keepScreenAwake')}
            />
          </View>
        ) : null}
      </View>
    </FormSheetShell>
  )
}

function ChordReadingControls() {
  const theme = useTheme()
  const { t } = useTranslation('song')
  const { options, saving, error } = useChordReading()
  const keys: (keyof ChordReadingOptions)[] = ['relativeDegrees', 'simplify', 'simplifySus', 'simplifyAdd']
  return <View>
    <OverlineLabel>{t('viewOptions.readingChords')}</OverlineLabel>
    {keys.map(key => <View key={key} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: theme.spacing.sm }}>
      <Text style={{ ...theme.typography.body, color: theme.colors.ink, flex: 1, marginRight: theme.spacing.md }}>{t(`viewOptions.${key}`)}</Text>
      <Switch
        value={options[key]}
        disabled={saving || ((key === 'simplifySus' || key === 'simplifyAdd') && !options.simplify)}
        onValueChange={value => { void setChordReadingOption(key, value).catch(() => undefined) }}
        trackColor={{ true: theme.colors.accent }}
        accessibilityLabel={t(`viewOptions.${key}`)}
      />
    </View>)}
    <Text style={{ ...theme.typography.body, color: theme.colors.sec }}>{t('viewOptions.displayOnly')}</Text>
    {saving ? <Text accessibilityLiveRegion="polite" style={{ ...theme.typography.body, color: theme.colors.sec }}>{t('viewOptions.savingReading')}</Text> : null}
    {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ ...theme.typography.body, color: theme.colors.danger }}>{t('viewOptions.readingSaveError')}</Text> : null}
  </View>
}
