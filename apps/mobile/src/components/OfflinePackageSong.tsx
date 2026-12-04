import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { serviceSongDocument } from '@lavozmisionera/core/songs/serviceSongDocument'
import { useAppDefaults } from '../lib/defaults'
import { useChordReading } from '../lib/chordReading'
import { useTheme } from '../theme/ThemeProvider'
import ChordChart from './ChordChart'
import ViewOptionsSheet from './ViewOptionsSheet'
import Button from './Button'

export default function OfflinePackageSong({ song }: { song: unknown }) {
  const theme = useTheme()
  const { t } = useTranslation('song')
  const { chordStyle } = useAppDefaults()
  const { options } = useChordReading()
  const [visible, setVisible] = useState(false)
  const [showChords, setShowChords] = useState(true)
  const [showSections, setShowSections] = useState(true)
  const [fontScale, setFontScale] = useState(1)
  const doc = useMemo(() => {
    try { return serviceSongDocument(song) } catch { return null }
  }, [song])
  if (!doc) return <Text accessibilityRole="alert" style={{ ...theme.typography.body, color: theme.colors.danger }}>{t('viewer.noChart')}</Text>
  return <View style={{ gap: theme.spacing.md }}>
    <Text style={{ ...theme.typography.rowTitle, color: theme.colors.ink }}>{doc.meta.title} · {doc.meta.key}</Text>
    <Button title={t('viewer.viewOptions')} variant="secondary" onPress={() => setVisible(true)} />
    <ChordChart doc={doc} steps={0} preferFlat={!!doc.meta.key?.includes('b')} showChords={showChords} showSections={showSections} chordStyle={chordStyle} fontScale={fontScale} displayKey={doc.meta.key} readingOptions={options} />
    <ViewOptionsSheet visible={visible} onClose={() => setVisible(false)} showChords={showChords} onShowChords={setShowChords} showSections={showSections} onShowSections={setShowSections} fontScale={fontScale} onFontScale={setFontScale} diagramContext={{ doc, steps: 0, preferFlat: !!doc.meta.key?.includes('b'), chordStyle }} />
  </View>
}
