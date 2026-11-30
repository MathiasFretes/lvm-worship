import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  packageKey,
  verifyManifest,
  serviceFromPackage,
} from '@lavozmisionera/core/setlists/servicePackages'
import { useAuth } from '../hooks/useAuth'
import {
  offlineOwner,
  grantOfflineAccess,
  subscribeOfflineAccess,
} from '../utils/setlists/offlineAccess'
import {
  servicePackages,
  packageHash,
  listServicePackages,
  waitForPackageCleanup,
} from '../features/setlist/servicePackageStorage'
import { prepareOfflineShell } from '../features/setlist/offlineShell'
import PageContainer from '../components/layout/PageContainer'
import { Button } from '../components/ui/layout-kit'
import './offline-service.css'

export default function OfflineServicePage() {
  const { session, loading } = useAuth(),
    [params] = useSearchParams(),
    { t } = useTranslation('pages')
  const cachedOwner = useSyncExternalStore(
      subscribeOfflineAccess,
      offlineOwner,
      () => '',
    ),
    userId =
      session?.user?.id ||
      (!loading || navigator.onLine === false ? cachedOwner : '')
  if (!userId)
    return (
      <PageContainer>
        <p role="status">
          {t(loading ? 'servicePack.loading' : 'servicePack.signIn')}
        </p>
        <Link to="/login">{t('servicePack.signIn')}</Link>
      </PageContainer>
    )
  if (
    !params.get('churchId') &&
    !params.get('annexId') &&
    !params.get('serviceId')
  )
    return (
      <PackageIndex
        key={userId}
        userId={userId}
        offlineAllowed={cachedOwner === userId}
      />
    )
  const scope = {
    userId,
    churchId: params.get('churchId'),
    annexId: params.get('annexId'),
    serviceId: params.get('serviceId'),
  }
  try {
    packageKey(scope)
  } catch {
    return (
      <PageContainer>
        <p role="alert">{t('servicePack.invalid')}</p>
      </PageContainer>
    )
  }
  return (
    <ScopedPackage
      key={packageKey(scope)}
      scope={scope}
      onlineAccount={session?.user?.id}
      offlineAllowed={cachedOwner === userId}
    />
  )
}
function PackageIndex({ userId, offlineAllowed }) {
  const { t } = useTranslation('pages'),
    [rows, setRows] = useState([]),
    [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    listServicePackages(userId)
      .then((result) => {
        if (active) setRows(result)
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [userId])
  const visibleRows = offlineAllowed ? rows : []
  return (
    <PageContainer>
      <h1>{t('servicePack.title')}</h1>
      {error && <p role="alert">{t('servicePack.storageError')}</p>}
      {!visibleRows.length && !error && <p>{t('servicePack.empty')}</p>}
      <ul>
        {visibleRows.map((content) => (
          <li key={packageKey(content.manifest.scope)}>
            <Link
              to={`/offline-service?${new URLSearchParams({ churchId: content.manifest.scope.churchId, annexId: content.manifest.scope.annexId, serviceId: content.manifest.scope.serviceId })}`}
            >
              {content.manifest.service.title} · {t('servicePack.annex')}{' '}
              {content.manifest.annexName || content.manifest.scope.annexId}
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/setlists">{t('servicePack.repertoire')}</Link>
    </PageContainer>
  )
}
function ScopedPackage({ scope, onlineAccount, offlineAllowed }) {
  const { t } = useTranslation('pages'),
    [content, setContent] = useState(null),
    [error, setError] = useState(''),
    [progress, setProgress] = useState(null),
    [outdated, setOutdated] = useState(false),
    [loaded, setLoaded] = useState(false)
  const running = useRef(null),
    authorization = useRef(null),
    account = useRef(onlineAccount)
  account.current = onlineAccount
  useEffect(() => {
    if (!offlineAllowed) {
      running.current?.abort()
      setContent(null)
    }
  }, [offlineAllowed])
  const visibleContent = offlineAllowed ? content : null
  const base = `/api/churches/${scope.churchId}/annexes/${scope.annexId}/services/${encodeURIComponent(scope.serviceId)}/offline`
  async function request(hash, signal) {
    const response = await fetch(`${base}${hash ? `/${hash}` : ''}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
      headers: { 'X-LVM-Account': scope.userId },
    })
    if (!response.ok)
      throw Object.assign(new Error('Package request failed'), {
        status: response.status,
      })
    return response.json()
  }
  useEffect(() => {
    const abort = new AbortController()
    authorization.current = abort
    let active = true
    async function load() {
      try {
        await waitForPackageCleanup(scope.userId)
        const saved = await servicePackages.read(scope)
        if (!active) return
        setContent(saved)
        setLoaded(true)
        if (account.current !== scope.userId) return
        try {
          const manifest = await request(null, abort.signal)
          await verifyManifest(manifest, scope, packageHash)
          if (active)
            setOutdated(!!saved && manifest.sha256 !== saved.manifest.sha256)
        } catch (e) {
          if (!abort.signal.aborted && [401, 403, 404].includes(e.status)) {
            await servicePackages.remove(scope)
            if (active) {
              setContent(null)
              setError(e.status === 401 ? 'sessionError' : 'permissionError')
            }
          }
        }
      } catch {
        if (active) {
          setError('storageError')
          setLoaded(true)
        }
      }
    }
    void load()
    return () => {
      active = false
      abort.abort()
      running.current?.abort()
    }
    // The component is keyed by the entire scope. Recheck access when the session becomes available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineAccount])
  async function prepare() {
    if (running.current || account.current !== scope.userId) return
    authorization.current?.abort()
    const abort = new AbortController()
    running.current = abort
    setError('')
    setProgress({ done: 0, total: 0 })
    try {
      await waitForPackageCleanup(scope.userId)
      if (abort.signal.aborted || account.current !== scope.userId)
        throw Object.assign(new Error('Cancelled'), { name: 'AbortError' })
      if (offlineOwner() !== scope.userId) {
        setContent(null)
        // A different tab may have signed out while this tab still has its old session.
        const manifest = await request(null, abort.signal)
        await verifyManifest(manifest, scope, packageHash)
        if (abort.signal.aborted || account.current !== scope.userId)
          throw Object.assign(new Error('Cancelled'), { name: 'AbortError' })
      }
      grantOfflineAccess(scope.userId)
      const result = await servicePackages.prepare(scope, {
        generation: crypto.randomUUID(),
        signal: abort.signal,
        isCurrent: () =>
          account.current === scope.userId && offlineOwner() === scope.userId,
        manifest: () => request(null, abort.signal),
        resource: (hash) => request(hash, abort.signal),
        onProgress: (done, total) => setProgress({ done, total }),
        prepareShell: () => prepareOfflineShell({ signal: abort.signal }),
      })
      if (!abort.signal.aborted) {
        setContent(result)
        setOutdated(false)
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        if ([401, 403, 404].includes(e.status)) {
          try {
            await servicePackages.remove(scope)
            setContent(null)
          } catch {
            setError('storageError')
            return
          }
        }
        setError(
          e.status === 409
            ? 'conflictError'
            : e.status === 401
              ? 'sessionError'
              : e.status === 403 || e.status === 404
                ? 'permissionError'
                : [
                      'StorageError',
                      'QuotaExceededError',
                      'InvalidStateError',
                      'UnknownError',
                    ].includes(e.name)
                  ? 'storageError'
                  : 'downloadError',
        )
      }
    } finally {
      if (running.current === abort) {
        running.current = null
        setProgress(null)
      }
    }
  }
  return (
    <PageContainer>
      <Link to="/offline-service">{t('servicePack.all')}</Link>
      <h1>
        {visibleContent?.manifest.service.title || t('servicePack.title')}
      </h1>
      <p>
        {t('servicePack.annex')}:{' '}
        {visibleContent?.manifest.annexName || scope.annexId}
      </p>
      {error && <p role="alert">{t(`servicePack.${error}`)}</p>}
      {outdated && <p role="status">{t('servicePack.outdated')}</p>}
      <div className="actions">
        <Button
          disabled={!!progress || onlineAccount !== scope.userId}
          onClick={() => void prepare()}
        >
          {t('servicePack.download')}
        </Button>
        {visibleContent && (
          <Button
            onClick={() => {
              const blob = new Blob(
                [JSON.stringify(serviceFromPackage(content), null, 2)],
                { type: 'application/json' },
              )
              const url = URL.createObjectURL(blob)
              const link = document.createElement('a')
              link.href = url
              link.download = `${scope.serviceId.replace(/[^\w-]/g, '_')}-service.json`
              link.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }}
          >
            {t('servicePack.exportPresenter')}
          </Button>
        )}
        {visibleContent && (
          <Button
            disabled={!!progress}
            onClick={async () => {
              try {
                await servicePackages.remove(scope)
                setContent(null)
              } catch {
                setError('storageError')
              }
            }}
          >
            {t('servicePack.remove')}
          </Button>
        )}
        {progress && (
          <Button onClick={() => running.current?.abort()}>
            {t('servicePack.cancel')}
          </Button>
        )}
      </div>
      {progress && (
        <p role="status">
          {t('servicePack.progress', {
            done: progress.done,
            total: progress.total,
          })}
        </p>
      )}
      {!loaded && <p role="status">{t('servicePack.loading')}</p>}
      {loaded && !visibleContent && <p>{t('servicePack.notSaved')}</p>}
      {visibleContent && (
        <>
          <p>
            {t('servicePack.saved', {
              date: new Date(content.savedAt).toLocaleString(),
              revision: content.manifest.serviceRevision,
              size: Math.ceil(content.manifest.totalBytes / 1024),
            })}
          </p>
          <p>{content.manifest.rights.credit}</p>
          <p>{t('servicePack.offlineLimit')}</p>
          {content.manifest.resources.map((descriptor) => (
            <PackageItem
              key={descriptor.id}
              item={content.resources[descriptor.sha256]}
            />
          ))}
        </>
      )}
    </PageContainer>
  )
}
function PackageItem({ item }) {
  if (item.kind === 'SONG')
    return (
      <section className="lvm-package-item">
        <h2>
          {item.song.title} · {item.song.key}
        </h2>
        {item.song.sections.map((section, index) => (
          <div key={index}>
            <h3>{section.label}</h3>
            {section.lines.map((line, i) => (
              <SongLine key={i} line={line} />
            ))}
          </div>
        ))}
      </section>
    )
  const part = item.sermon || item.scripture || item.announcement
  return (
    <section className="lvm-package-item">
      <h2>{part.title || part.reference}</h2>
      {part.version && <p>{part.version}</p>}
      <p className="lvm-package-text">{part.body || part.text}</p>
      {part.source && <p>{part.source}</p>}
    </section>
  )
}
function SongLine({ line }) {
  const chords = [...line.chords].sort((a, b) => a.index - b.index)
  if (!chords.length)
    return <p className="lvm-package-text">{line.text || ' '}</p>
  const segments = []
  if (chords[0].index > 0)
    segments.push({ chord: ' ', text: line.text.slice(0, chords[0].index) })
  chords.forEach((chord, index) =>
    segments.push({
      chord: chord.symbol,
      text: line.text.slice(
        chord.index,
        chords[index + 1]?.index ?? line.text.length,
      ),
    }),
  )
  return (
    <div className="lvm-package-song-line">
      {segments.map((segment, index) => (
        <span key={index}>
          <strong>{segment.chord}</strong>
          <span>{segment.text || ' '}</span>
        </span>
      ))}
    </div>
  )
}
