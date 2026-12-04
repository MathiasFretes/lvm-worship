import { describe, expect, it } from 'vitest'
import { createInstance } from 'i18next'
import { connectedWorshipFailure } from '../connectedWorshipErrors'
import profile from '../../i18n/locales/es/profile.json'
import setlist from '../../i18n/locales/es/setlist.json'
import { createWorshipJournalStorage } from '../worshipJournalStorage'
import { createWorshipExchangeRepository } from '@lavozmisionera/core/setlists/worshipExchange'

describe('connected Service feedback in Spanish', () => {
  it.each(['loadError', 'sendError'] as const)('distinguishes authorization from connectivity during %s', async fallback => {
    const i18n = createInstance()
    await i18n.init({ lng: 'es', fallbackLng: false, resources: { es: { setlist } }, defaultNS: 'setlist' })
    const denied = i18n.t(connectedWorshipFailure({ status: 403, message: 'Private server detail' }, fallback))
    expect(denied).toContain('No tenés permiso')
    expect(denied).toContain('responsable de tu iglesia')
    expect(denied).not.toMatch(/conexión|Private server detail/)
    expect(i18n.t(connectedWorshipFailure({ status: 401 }, fallback))).toContain('iniciar sesión')
    expect(i18n.t(connectedWorshipFailure({ status: 404 }, fallback))).toContain('enlace actualizado')
    expect(i18n.t(connectedWorshipFailure({ status: 409 }, fallback))).toContain('Cancelá el envío pendiente')
    expect(i18n.t(connectedWorshipFailure(new TypeError('Network request failed'), fallback))).toContain('conexión')
  })

  it('keeps unknown failures recoverable without exposing arbitrary server messages', () => {
    for (const error of [null, undefined, 'sensitive', { status: 500 }, { status: '403' }]) {
      expect(connectedWorshipFailure(error, 'loadError')).toBe('service.connected.loadError')
    }
  })

  it('uses Spanish for the account actions seen in the physical gate', () => {
    expect(profile.title).toBe('Cuenta')
    expect(profile.sections.profile).toBe('PERFIL')
    expect(profile.yourIcon).toBe('Tu ícono')
    expect(profile.logOut).toBe('Cerrar sesión')
    expect(profile.deleteAccount).toBe('Eliminar cuenta')
    expect(profile.nameSheet.saveFailedMessage).toContain('conexión')
  })

  it('distinguishes storage and network failures without trusting arbitrary diagnostic text', () => {
    expect(connectedWorshipFailure({ kind: 'storage', message: 'secret SQLITE_FULL' }, 'sendError')).toBe('service.connected.storageError')
    expect(connectedWorshipFailure(new Error('network request failed from server'), 'sendError')).toBe('service.connected.sendError')
    expect(connectedWorshipFailure({ status: 403, kind: 'storage' }, 'loadError')).toBe('service.connected.permissionDenied')
    expect(connectedWorshipFailure({ status: 409 }, 'loadError', true)).toBe('service.arrangements.scopeChanged')
    expect(connectedWorshipFailure({ status: 409 }, 'sendError')).toBe('service.connected.conflict')
  })

  it('marks real journal I/O failures before any send and keeps the last durable draft', async () => {
    const rows = new Map<string, string>()
    let fail = false
    const storage = createWorshipJournalStorage({ getItem: async key => rows.get(key) ?? null, setItem: async (key, value) => { if (fail) throw new Error('SQLITE_FULL private detail'); rows.set(key, value) } })
    const scope = { userId: 'qa', churchId: '00000000-0000-4000-8000-000000000001', serviceId: 'service', branchId: '00000000-0000-4000-8000-000000000002' }
    let calls = 0
    const repo = createWorshipExchangeRepository({ scope, storage, uuid: () => '00000000-0000-4000-8000-000000000003', isActive: () => true, request: async () => { calls++; return new Response(JSON.stringify({ context: { schemaVersion: '0.1', serviceId: 'service', title: 'Culto QA', startsAt: '2026-12-02T12:00:00Z', setlistId: 'set', name: 'Ensayo' }, revision: 0, serviceRevision: 1, canPrepare: true })) } })
    await repo.refresh()
    await repo.edit(draft => ({ ...draft, entries: [{ id: '00000000-0000-4000-8000-000000000004', song: { id: 'song', title: 'Original QA', originalKey: 'D', chordpro_content: '[D]Texto original' }, toKey: null }] }))
    const before = await repo.read(), bytes = [...rows.values()][0]
    fail = true
    try { await repo.queue(); throw new Error('Queue should fail') }
    catch (error) { expect(connectedWorshipFailure(error, 'sendError')).toBe('service.connected.storageError') }
    expect(calls).toBe(1)
    expect([...rows.values()][0]).toBe(bytes)
    expect(await repo.read()).toEqual(before)
    const unreadable = createWorshipJournalStorage({ getItem: async () => { throw new Error('read denied') }, setItem: async () => {} })
    await expect(unreadable.getItem('qa')).rejects.toMatchObject({ kind: 'storage' })
  })
})
