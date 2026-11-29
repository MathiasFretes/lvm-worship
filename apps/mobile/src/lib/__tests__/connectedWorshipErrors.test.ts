import { describe, expect, it } from 'vitest'
import { createInstance } from 'i18next'
import { connectedWorshipFailure } from '../connectedWorshipErrors'
import profile from '../../i18n/locales/es/profile.json'
import setlist from '../../i18n/locales/es/setlist.json'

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
})
