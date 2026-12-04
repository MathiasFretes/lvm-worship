import { memo, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { ActivityIndicator, FlatList, Pressable, Switch, Text, View, useWindowDimensions } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTranslation } from 'react-i18next'
import { formatChord, type SongDoc } from '@lavozmisionera/core'
import {
  chordVoicings, collectDocumentChords, keyboardVoicing, orientFretDiagram, pitchName,
  PRACTICE_INSTRUMENTS, type FretVoicing, type PracticeInstrument,
} from '@lavozmisionera/core/songs/practiceMusic'
import { createDiagramPreferences } from '../lib/diagramPreferences'
import { useTheme } from '../theme/ThemeProvider'
import FormSheetShell from './FormSheetShell'
import type { ChordStyle } from './ChordChart'

const preferences = createDiagramPreferences(AsyncStorage)
const instruments = Object.keys(PRACTICE_INSTRUMENTS) as PracticeInstrument[]

export type DiagramContext = { doc: SongDoc; steps: number; preferFlat: boolean; chordStyle: ChordStyle }

export default function ChordDiagramsPanel({ doc, steps, preferFlat, chordStyle, onBack }: DiagramContext & { onBack: () => void }) {
  const theme = useTheme()
  const { t } = useTranslation('song')
  const { height } = useWindowDimensions()
  const { options, ready, saving, error } = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot, preferences.getSnapshot)
  useEffect(() => { void preferences.hydrate() }, [])
  const symbols = useMemo(() => collectDocumentChords(doc, steps, preferFlat), [doc, steps, preferFlat])
  return <FormSheetShell title={t('diagrams.title')} actionLabel={t('common:back')} onAction={onBack}>
    <FlatList
      style={{ maxHeight: height * 0.65 }}
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}
      contentInsetAdjustmentBehavior="automatic"
      data={ready ? symbols : []}
      keyExtractor={symbol => `${options.instrument}:${symbol}`}
      renderItem={({ item }) => <DiagramCard symbol={item} instrument={options.instrument} leftHanded={options.leftHanded} preferFlat={preferFlat} chordStyle={chordStyle} />}
      ListHeaderComponent={<View style={{ gap: theme.spacing.md }}>
        <Text style={{ ...theme.typography.body, color: theme.colors.sec }}>{t('diagrams.originalShapes')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {instruments.map(instrument => <Pressable
            key={instrument}
            accessibilityRole="radio"
            accessibilityState={{ selected: instrument === options.instrument, disabled: !ready || saving }}
            disabled={!ready || saving}
            onPress={() => { void preferences.update({ instrument }).catch(() => undefined) }}
            style={{ minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radii.md, paddingHorizontal: theme.spacing.md, backgroundColor: instrument === options.instrument ? theme.colors.accent : theme.colors.surfaceAlt }}
          ><Text style={{ ...theme.typography.body, color: instrument === options.instrument ? theme.colors.onAccent : theme.colors.ink }}>{t(`diagrams.${instrument}`)}</Text></Pressable>)}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
          <Text style={{ ...theme.typography.body, color: theme.colors.ink, flex: 1 }}>{t('diagrams.leftHanded')}</Text>
          <Switch value={options.leftHanded} disabled={!ready || saving || options.instrument === 'keyboard'} accessibilityLabel={t('diagrams.leftHanded')} trackColor={{ true: theme.colors.accent }} onValueChange={leftHanded => { void preferences.update({ leftHanded }).catch(() => undefined) }} />
        </View>
        {!ready || saving ? <ActivityIndicator accessibilityLabel={t('diagrams.saving')} color={theme.colors.textAccent} /> : null}
        {error ? <Text accessibilityRole="alert" style={{ ...theme.typography.body, color: theme.colors.danger }}>{t('diagrams.saveError')}</Text> : null}
      </View>}
      ListEmptyComponent={ready ? <Text style={{ ...theme.typography.body, color: theme.colors.sec }}>{t('diagrams.empty')}</Text> : null}
    />
  </FormSheetShell>
}

const DiagramCard = memo(function DiagramCard({ symbol, instrument, leftHanded, preferFlat, chordStyle }: {
  symbol: string; instrument: PracticeInstrument; leftHanded: boolean; preferFlat: boolean; chordStyle: ChordStyle
}) {
  const theme = useTheme()
  const { t } = useTranslation('song')
  const [variation, setVariation] = useState(0)
  const positions = useMemo(() => chordVoicings(symbol, instrument), [symbol, instrument])
  const notes = useMemo(() => instrument === 'keyboard' ? keyboardVoicing(symbol) : [], [symbol, instrument])
  const voicing = positions[variation]
  const name = formatChord(symbol, { style: chordStyle })
  const tuning = PRACTICE_INSTRUMENTS[instrument]
  const strings = tuning ? (leftHanded ? [...tuning].reverse() : tuning).map(note => pitchName(note % 12, preferFlat)).join(', ') : ''
  const frets = voicing ? orientFretDiagram(voicing, leftHanded).frets.map(fret => fret < 0 ? t('diagrams.muted') : fret === 0 ? t('diagrams.open') : String(fret)).join(', ') : ''
  const available = instrument === 'keyboard' ? notes.length > 0 : !!voicing
  return <View style={{ alignItems: 'center', padding: theme.spacing.md, gap: theme.spacing.sm, backgroundColor: theme.colors.surfaceAlt, borderRadius: theme.radii.md }}>
    <Text accessibilityRole="header" style={{ ...theme.typography.rowTitle, color: theme.colors.ink }}>{name}</Text>
    {available ? <View accessible accessibilityRole="image" accessibilityLabel={instrument === 'keyboard'
      ? t('diagrams.keyboardDescription', { chord: name, notes: notes.map(note => `${pitchName(note % 12, preferFlat)}${Math.floor(note / 12) - 1}`).join(', ') })
      : t('diagrams.fretDescription', { chord: name, strings, frets })}>
      {instrument === 'keyboard' ? <KeyboardDiagram notes={notes} /> : <FretDiagram voicing={voicing} leftHanded={leftHanded} />}
    </View> : <Text style={{ ...theme.typography.body, color: theme.colors.sec }}>{t('diagrams.unavailable')}</Text>}
    {voicing ? <Text style={{ ...theme.typography.rowMeta, color: theme.colors.sec }}>{t('diagrams.position', { number: voicing.position })}</Text> : null}
    {positions.length > 1 ? <Pressable accessibilityRole="button" accessibilityLabel={t('diagrams.nextPosition', { chord: name })} onPress={() => setVariation(value => (value + 1) % positions.length)} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: theme.spacing.md }}>
      <Text style={{ ...theme.typography.body, color: theme.colors.textAccent }}>{t('diagrams.variation', { current: variation + 1, total: positions.length })}</Text>
    </Pressable> : null}
  </View>
})

function FretDiagram({ voicing, leftHanded }: { voicing: FretVoicing; leftHanded: boolean }) {
  const theme = useTheme()
  const oriented = orientFretDiagram(voicing, leftHanded)
  const x = (index: number) => 20 + index * 100 / (oriented.frets.length - 1)
  const y = (fret: number) => 30 + (fret - oriented.position + 0.5) * 24
  return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: 140, height: 140 }}>
    {Array.from({ length: 5 }, (_, index) => <View key={`fret:${index}`} style={{ position: 'absolute', left: 20, top: 30 + index * 24, width: 100, height: index === 0 && oriented.position === 1 ? 3 : 1, backgroundColor: theme.colors.sec }} />)}
    {oriented.barres.map((barre, index) => <View key={`barre:${index}`} style={{ position: 'absolute', left: x(barre.start), top: y(barre.fret) - 5, width: x(barre.end) - x(barre.start), height: 10, borderRadius: 5, backgroundColor: theme.colors.ink }} />)}
    {oriented.frets.map((fret, index) => <View key={index}>
      <View style={{ position: 'absolute', left: x(index), top: 30, width: 1, height: 96, backgroundColor: theme.colors.sec }} />
      {fret > 0 ? <View style={{ position: 'absolute', left: x(index) - 8, top: y(fret) - 8, width: 16, height: 16, borderRadius: 8, backgroundColor: theme.colors.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Text allowFontScaling={false} style={{ fontSize: 11, color: theme.colors.surfaceAlt }}>{oriented.fingers[index]}</Text>
      </View> : <Text allowFontScaling={false} style={{ position: 'absolute', left: x(index) - 8, top: 4, width: 16, textAlign: 'center', fontSize: 15, color: theme.colors.ink }}>{fret < 0 ? '×' : '○'}</Text>}
    </View>)}
  </View>
}

function KeyboardDiagram({ notes }: { notes: number[] }) {
  const theme = useTheme()
  const first = Math.floor(Math.min(...notes) / 12) * 12
  const octaves = Math.max(1, Math.ceil((Math.max(...notes) - first + 1) / 12))
  const whites = Array.from({ length: octaves * 12 }, (_, index) => first + index).filter(note => ![1, 3, 6, 8, 10].includes(note % 12))
  const width = 240 / whites.length
  return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: 240, height: 100 }}>
    {whites.map((note, index) => <View key={note} style={{ position: 'absolute', left: index * width, width, height: 96, borderWidth: 1, borderColor: theme.colors.ink, backgroundColor: notes.includes(note) ? theme.colors.accent : theme.colors.surface }} />)}
    {whites.map((note, index) => [0, 2, 5, 7, 9].includes(note % 12) ? <View key={note} style={{ position: 'absolute', left: (index + 1) * width - width / 3, width: width * 2 / 3, height: 60, borderWidth: 1, borderColor: theme.colors.ink, backgroundColor: notes.includes(note + 1) ? theme.colors.accent : theme.colors.ink }} /> : null)}
  </View>
}
