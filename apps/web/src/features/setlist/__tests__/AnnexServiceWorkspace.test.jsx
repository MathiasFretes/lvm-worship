import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AnnexServiceWorkspace from '../AnnexServiceWorkspace'
import { serviceScope } from '../serviceDrafts'
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key, args = {}) => `${key}${args.revision ? ` ${args.revision}` : ''}${args.title ? ` ${args.title}` : ''}` }) }))
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ session: { user: { id: 'account-a' } } }) }))
vi.mock('../../../hooks/useSongs', () => ({ useSongs: () => ({ songs: [{ id: 'plain-song', title: 'Canción común', originalKey: 'G', chordpro_content: '[G]Cantamos [D]juntos' }], loading: false }) }))
const churchId = '00000000-0000-4000-8000-000000000011', annexId = '00000000-0000-4000-8000-000000000012', arrangementId = '00000000-0000-4000-8000-000000000013'
const props = { userId: 'account-a', churchId, annexId, serviceId: 'culto/uno' }
const context = { schemaVersion: '0.1', serviceId: props.serviceId, title: 'Culto de prueba', startsAt: '2026-11-30T18:00:00-03:00', setlistId: 'set-a', name: 'Música' }
const row = { id: arrangementId, sourceSongId: arrangementId, revision: 1, document: { name: 'Acústico', genre: 'Adoración', preparation: 'new', links: [], song: { songId: arrangementId, title: 'Versión original', key: 'G', arrangement: [1], sections: [{ kind: 'verse', label: 'Estrofa', lines: [{ text: '😀 [literal] Cantamos', chords: [{ symbol: 'G/B', index: 3 }] }] }] } } }
let writes, exchange, offline, conflict, fetcher
beforeEach(() => {
  localStorage.clear(); writes = []; offline = false; conflict = false
  exchange = { context, annexId, revision: 0, serviceRevision: 1, canPrepare: true, plan: null }
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: (_key, run) => run() } })
  fetcher = vi.fn(async (path, init) => {
    if (offline) throw new Error('Offline')
    if (path.endsWith('/get_service_offline_settings')) return Response.json({ church_id: churchId, annex_id: annexId, service_id: props.serviceId })
    if (path.endsWith('/list_song_arrangements') || path.endsWith('/get_song_arrangement_versions')) return Response.json([row])
    if (path.endsWith('/save_worship_arrangements') || init.method === 'PUT') {
      const stored = JSON.parse([...Array(localStorage.length)].map((_, n) => localStorage.key(n)).filter(key => key.startsWith('lvm.worship.connected.v1:')).map(key => localStorage.getItem(key))[0])
      const body = JSON.parse(init.body)
      expect(stored.pending.id).toBe(body.p_operation_id || init.headers['X-LVM-Operation'])
      writes.push(body)
      if (conflict) return Response.json({ message: 'Conflict' }, { status: 409 })
      exchange = { ...exchange, revision: exchange.revision + 1, plan: stored.pending.input.plan }
    }
    return Response.json(exchange)
  })
  vi.stubGlobal('fetch', fetcher)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })
const click = key => fireEvent.click(screen.getByRole('button', { name: key }))
it('filters arrangement discovery by preparation and genre without changing the current repertoire', async () => {
  render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba')
  click('connectedArrangements.load')
  await screen.findByRole('button', { name: 'Acústico · Versión original' })
  fireEvent.click(screen.getByRole('radio', { name: 'connectedArrangements.preparation.rehearsed' }))
  expect(screen.queryByRole('button', { name: 'Acústico · Versión original' })).not.toBeInTheDocument()
  expect(screen.getByText('connectedArrangements.noResults')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: 'connectedArrangements.preparation.new' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Adoración' }))
  expect(screen.getByRole('button', { name: 'Acústico · Versión original' })).toBeInTheDocument()
  expect(screen.queryAllByRole('combobox')).toHaveLength(0)
  expect(writes).toHaveLength(0)
})
// Keep all interactions on real controls while the shared journal remains unmocked.
it('selects a version, duplicates it, transposes independently and submits a mixed ordered repertoire', async () => {
  render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba')
  click('connectedArrangements.load')
  fireEvent.click(await screen.findByRole('button', { name: 'Acústico · Versión original' }))
  fireEvent.click(await screen.findByRole('button', { name: 'connectedArrangements.version 1' }))
  expect(screen.getByText('😀 [literal] Cantamos')).toBeInTheDocument()
  click('connectedArrangements.addVersion')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'connectedArrangements.addVersion' })).not.toBeInTheDocument())
  click('connectedArrangements.duplicate')
  await waitFor(() => expect(screen.getAllByRole('combobox')).toHaveLength(2))
  fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'A' } })
  click('Canción común')
  await waitFor(() => expect(screen.getAllByRole('combobox')).toHaveLength(3))
  click('connectedArrangements.send')
  await waitFor(() => expect(writes).toHaveLength(1))
  expect(writes[0].p_selections).toMatchObject([{ arrangementId, revision: 1, key: 'G' }, { arrangementId, revision: 1, key: 'A' }, { song: { songId: 'plain-song', key: 'G' } }])
  expect(exchange.plan.songs[1].sections[0].lines[0]).toMatchObject({ text: '😀 [literal] Cantamos', chords: [{ symbol: 'A/C#' }] })
})

it('keeps offline changes across remount and preserves a real conflict until explicit resolution', async () => {
  const first = render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba'); click('Canción común')
  await waitFor(() => expect(screen.getByRole('combobox')).toBeInTheDocument())
  offline = true; click('connectedArrangements.send')
  await screen.findByRole('alert')
  first.unmount()
  conflict = true; offline = false
  render(<AnnexServiceWorkspace {...props} />)
  await screen.findByRole('button', { name: 'connectedArrangements.cancel' })
  await waitFor(() => expect(writes).toHaveLength(1))
  await screen.findByRole('alert')
  fireEvent(window, new Event('online'))
  await waitFor(() => expect(screen.getByRole('button', { name: 'connectedArrangements.retry' })).toBeDisabled())
  expect(writes).toHaveLength(1)
  click('connectedArrangements.cancel')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'connectedArrangements.cancel' })).toBeNull())
  click('connectedArrangements.refresh')
  await waitFor(() => expect(screen.getByRole('button', { name: 'connectedArrangements.send' })).not.toBeDisabled())
  expect(screen.getByRole('combobox')).toHaveValue('G')
})

it('retains the selection after storage failure and blocks writes when preparation permission is absent', async () => {
  exchange.canPrepare = false
  const first = render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba')
  expect(screen.getByRole('button', { name: 'Canción común' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'connectedArrangements.load' })).toBeDisabled()
  first.unmount(); localStorage.clear(); exchange.canPrepare = true
  render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba')
  click('connectedArrangements.load')
  fireEvent.click(await screen.findByRole('button', { name: 'Acústico · Versión original' }))
  fireEvent.click(await screen.findByRole('button', { name: 'connectedArrangements.version 1' }))
  const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Quota') })
  click('connectedArrangements.addVersion')
  await screen.findByRole('alert')
  expect(screen.getByRole('button', { name: 'connectedArrangements.addVersion' })).toBeInTheDocument()
  expect(writes).toHaveLength(0)
  spy.mockRestore()
  click('connectedArrangements.addVersion')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'connectedArrangements.addVersion' })).toBeNull())
  expect(screen.getAllByRole('combobox')).toHaveLength(1)
})

it('explains missing cross-tab coordination instead of editing without a lock', async () => {
  Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
  render(<AnnexServiceWorkspace {...props} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('connectedArrangements.unsupported')
  expect(screen.getByRole('button', { name: 'Canción común' })).toBeDisabled()
  expect(fetcher).not.toHaveBeenCalled()
  expect(localStorage.length).toBe(0)
})

it('explicitly prepares offline access only after the scoped draft can be read', async () => {
  render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba')
  expect(localStorage.getItem('lvm.offline-access.v1')).toBeNull()
  click('connectedArrangements.prepareOffline')
  await screen.findByText('connectedArrangements.offlineReady')
  expect(JSON.parse(localStorage.getItem('lvm.offline-access.v1'))).toEqual({ version: 1, ownerId: props.userId })
  expect(writes).toHaveLength(0)
})

it('previews and explicitly copies an older draft without changing its original or sending it', async () => {
  const key = serviceScope(props.userId, churchId, props.serviceId).prefix + '00000000-0000-4000-8000-000000000099'
  const raw = JSON.stringify({ name: 'Ensayo anterior', entries: [{ songId: 'old-song', toKey: 'A', notes: 'Entrar suave', sourceSong: { id: 'old-song', title: 'Canción anterior', originalKey: 'G', chordpro_content: '[G/B]Cantamos juntos' } }] })
  localStorage.setItem(key, raw)
  render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba')
  click('Canción común')
  await waitFor(() => expect(screen.getByRole('combobox')).toBeInTheDocument())
  click('connectedArrangements.recover')
  click('Ensayo anterior · 1')
  expect(screen.getByText('Entrar suave')).toBeInTheDocument()
  expect(screen.getByRole('combobox')).toHaveValue('G')
  click('connectedArrangements.recoveryCopy')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'connectedArrangements.recoveryCopy' })).toBeNull())
  expect(screen.getByRole('combobox')).toHaveValue('A')
  expect(screen.getByText('Canción anterior')).toBeInTheDocument()
  expect(screen.getByText('Entrar suave')).toBeInTheDocument()
  expect(localStorage.getItem(key)).toBe(raw)
  expect(writes).toHaveLength(0)
})

it('rejects a recovery confirmation if another local edit happened after the preview', async () => {
  const key = serviceScope(props.userId, churchId, props.serviceId).prefix + '00000000-0000-4000-8000-000000000099'
  localStorage.setItem(key, JSON.stringify({ name: 'Ensayo anterior', entries: [{ songId: 'old-song', sourceSong: { id: 'old-song', title: 'Anterior', originalKey: 'G', chordpro_content: '[G]Cantamos' } }] }))
  render(<AnnexServiceWorkspace {...props} />)
  await screen.findByText('Culto de prueba')
  click('connectedArrangements.recover'); click('Ensayo anterior · 1')
  click('Canción común')
  await waitFor(() => expect(screen.getByRole('combobox')).toBeInTheDocument())
  click('connectedArrangements.recoveryCopy')
  await screen.findByRole('alert')
  expect(screen.getByRole('combobox')).toHaveValue('G')
  expect(screen.queryByText('Anterior', { selector: 'strong' })).toBeNull()
  expect(writes).toHaveLength(0)
})
