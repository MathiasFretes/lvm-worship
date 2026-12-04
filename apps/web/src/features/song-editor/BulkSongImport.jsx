import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { createSongImport, previewSongImport } from '@lavozmisionera/core/songs/bulkImport'
import { Button, Card } from '../../components/ui/layout-kit'
import { fetchPersonalSongs } from '@lavozmisionera/core'
import { supabase } from '../../lib/supabase'

const storage = { getItem: async key => localStorage.getItem(key), setItem: async (key, value) => localStorage.setItem(key, value) }

export default function BulkSongImport(props) {
  const { t } = useTranslation('pages')
  const [open, setOpen] = useState(false)
  return open ? <ImportContent {...props} /> : <Button onClick={() => setOpen(true)}>{t('bulk.title')}</Button>
}

function ImportContent({ accountId, songs, catalogReady }) {
  const { t } = useTranslation('pages')
  const [personal, setPersonal] = useState({ rows: [], loading: true, error: false })
  const [attempt, setAttempt] = useState(0)
  const [rows, setRows] = useState([])
  const [selected, setSelected] = useState(new Set())
  const [batch, setBatch] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const repository = useRef(null)
  const fileInput = useRef(null)
  const flight = useRef(null)
  useEffect(() => {
    let active = true
    setPersonal({ rows: [], loading: true, error: false })
    fetchPersonalSongs(supabase).then(rows => { if (active) setPersonal({ rows, loading: false, error: false }) })
      .catch(() => { if (active) setPersonal({ rows: [], loading: false, error: true }) })
    return () => { active = false }
  }, [accountId, attempt])
  useEffect(() => {
    let active = true
    setRows([]); setBatch(null); setSelected(new Set()); setError(''); setBusy(false)
    const repo = createSongImport({ accountId, storage, isActive: () => active, uuid: () => crypto.randomUUID(),
      runExclusive: (key, run) => {
        if (!navigator.locks) throw new Error('bulk.lockUnavailable')
        return navigator.locks.request(key, run)
      },
      request: async input => {
        const result = await supabase.rpc('mutate_editor_song', input)
        if (result.error) throw result.error
        return result.data
      } })
    repository.current = repo
    repo.read().then(value => { if (active) setBatch(value) }).catch(() => { if (active) setError('bulk.invalidJournal') })
    return () => { active = false; if (repository.current === repo) repository.current = null }
  }, [accountId])
  async function task(action) {
    const repo = repository.current
    if (!repo || flight.current === repo) return
    flight.current = repo; setBusy(true); setError('')
    try { await action(repo) }
    catch (failure) { if (repository.current === repo) setError(failure.message?.startsWith('bulk.') ? failure.message : 'bulk.failed') }
    finally { if (flight.current === repo) flight.current = null; if (repository.current === repo) setBusy(false) }
  }
  async function preview(event) {
    const files = [...event.target.files]
    event.target.value = ''
    if (!files.length) return
    await task(async repo => {
      if (files.length > 100 || files.reduce((size, file) => size + file.size, 0) > 2000000) throw new Error('bulk.limits')
      const inputs = await Promise.all(files.map(async file => ({ name: file.name, text: await file.text() })))
      const values = previewSongImport(inputs, [...songs, ...personal.rows])
      if (repository.current !== repo) return
      setRows(values); setSelected(new Set(values.filter(row => row.form && !row.duplicates.length).map(row => row.number)))
    })
  }
  async function save(repo) {
    let current = batch || await repo.prepare(rows.filter(row => selected.has(row.number)))
    if (repository.current !== repo) return
    setBatch(current)
    current = await repo.run(value => { if (repository.current === repo) setBatch(value) })
    if (repository.current === repo) setBatch(current)
  }
  function downloadReport() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(batch, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a'); link.href = url; link.download = 'LVM-import-report.json'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <Card as="section" className="lvm-bulk-import">
    <h2>{t('bulk.title')}</h2>
    <p>{t('bulk.hint')}</p>
    <p>{t('bulk.format')}</p>
    {!batch && <>
      <Button disabled={busy || !accountId || !catalogReady || personal.loading || personal.error || !navigator.locks} onClick={() => fileInput.current?.click()}>{t('bulk.choose')}</Button>
      {(!catalogReady || personal.error) && <p role="alert">{t('bulk.catalogUnavailable')}</p>}
      {personal.error && <Button onClick={() => setAttempt(value => value + 1)}>{t('bulk.retry')}</Button>}
      {!navigator.locks && <p role="alert">{t('bulk.lockUnavailable')}</p>}
      <input ref={fileInput} type="file" multiple accept=".json,.chordpro,.pro,.cho,.chord,.cpr" hidden onChange={preview} />
      <ol>{rows.map(row => <li key={row.number}>
        <label><input type="checkbox" checked={selected.has(row.number)} disabled={!row.form || busy} onChange={() => setSelected(value => {
          const next = new Set(value); if (next.has(row.number)) next.delete(row.number); else next.add(row.number); return next
        })} />{row.number}. {row.form?.title || row.name}</label>
        {!!row.errors.length && <p role="alert">{t('bulk.rowErrors', { fields: row.errors.join(', ') })}</p>}
        {!!row.duplicates.length && <p>{t('bulk.duplicates', { titles: row.duplicates.join(', ') })}</p>}
        {row.form && <details><summary>{t('bulk.preview')}</summary><p>{row.form.artist} · {row.form.default_key} · {row.form.tags.join(', ')}</p><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.form.chordpro_content}</pre></details>}
      </li>)}</ol>
    </>}
    {batch && <ul>{batch.items.map(item => <li key={item.operationId}>
      {item.row.form.title} — {t(item.saved ? 'bulk.saved' : 'bulk.pending')}
      {item.saved && <> · <Link to={`/portal/editor?p=${item.draftId}`}>{t('bulk.open')}</Link></>}
    </li>)}</ul>}
    {!!error && <p role="alert">{t(error)}</p>}
    {busy && <p role="status">{t('bulk.saving')}</p>}
    <Button disabled={busy || (!batch && !selected.size) || (batch && batch.items.every(item => item.saved))} onClick={() => void task(save)}>{t(batch ? 'bulk.retry' : 'bulk.save')}</Button>
    {batch && <Button disabled={busy} onClick={downloadReport}>{t('bulk.report')}</Button>}
    {batch?.items.some(item => !item.saved) && <Button disabled={busy} onClick={() => {
      if (!globalThis.confirm(t('bulk.discardWarning'))) return
      void task(async repo => { await repo.discard(); if (repository.current === repo) { setBatch(null); setRows([]); setSelected(new Set()); setAttempt(value => value + 1) } })
    }}>{t('bulk.discard')}</Button>}
    {batch?.items.every(item => item.saved) && <Button disabled={busy} onClick={() => void task(async repo => {
      await repo.clear(); if (repository.current === repo) { setBatch(null); setRows([]); setSelected(new Set()); setAttempt(value => value + 1) }
    })}>{t('bulk.next')}</Button>}
  </Card>
}
