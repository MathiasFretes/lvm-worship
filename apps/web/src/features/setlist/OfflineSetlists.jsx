import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/ui/layout-kit'
import { TrashIcon } from '../../components/Icons'
import { offlineSetlists, notifyOfflineSetlists, useOfflineSetlists } from '../../hooks/useOfflineSetlists'
import { showToast } from '../../utils/app/toast'
import { offlineSetlistSummary } from '@lavozmisionera/core/setlists/offlineSetlists'

export default function OfflineSetlists() {
  const { t } = useTranslation('pages')
  const { ownerId, setlists, error } = useOfflineSetlists()
  const summaries = setlists.map(set => ({ set, ...offlineSetlistSummary(set) }))
  if (!ownerId || (!error && !setlists.length)) return null
  return <section className="lvm-offline-sets" aria-label={t('setlist.savedOnDevice')}>
    <h2>{t('setlist.savedOnDevice')}</h2>
    {!error && setlists.length ? <p>{t('setlist.offlineUsage', { total: setlists.length, size: Math.ceil(summaries.reduce((sum, item) => sum + item.bytes, 0) / 1024) })}</p> : null}
    {error ? <p role="alert">{t('mixer.restoreError')}</p> : <ul>
      {summaries.map(({ set, bytes, songOccurrences, readings }) => <li key={set.id}>
        <Link to={`/worship?offline=${encodeURIComponent(set.id)}`}>
          <strong>{set.name}</strong>
          <span>{new Date(set.savedAt).toLocaleString()}</span>
          <span>{t('setlist.offlineContents', { songs: songOccurrences, readings, size: Math.ceil(bytes / 1024) })}</span>
        </Link>
        <Button variant="secondary" size="sm" iconLeft={<TrashIcon />} onClick={async () => {
          try {
            await offlineSetlists.remove(ownerId, set.id)
            notifyOfflineSetlists()
          } catch { showToast(t('mixer.saveError')) }
        }} aria-label={`${t('mixer.deleteSaved')}: ${set.name}`}>
          {t('mixer.deleteSaved')}
        </Button>
      </li>)}
    </ul>}
  </section>
}
