import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import React from 'react'
import { AuthProvider, useAuth } from '../useAuth'
import { grantOfflineAccess, offlineOwner } from '../../utils/setlists/offlineAccess'

const { authListener, unsubscribe, getSession, profileRequest } = vi.hoisted(() => ({
  authListener: vi.fn(),
  unsubscribe: vi.fn(),
  getSession: vi.fn(),
  profileRequest: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession,
      onAuthStateChange: vi.fn((callback) => {
        authListener.mockImplementation(callback)
        return { data: { subscription: { unsubscribe } } }
      }),
    },
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: profileRequest,
    }),
  }
}))

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>
beforeEach(() => {
  localStorage.clear()
  getSession.mockReset().mockResolvedValue({ data: { session: null }, error: null })
  profileRequest.mockReset().mockResolvedValue({ data: null, error: null })
})

describe('LVM authentication state contract', () => {
  it('ignores the initial session response if a newer account event already arrived', async () => {
    const { result } = renderHook(useAuth, { wrapper })
    await act(async () => authListener('SIGNED_IN', { user: { id: 'second' } }))
    await act(async () => authListener('INITIAL_SESSION', { user: { id: 'first' } }))
    expect(result.current.session.user.id).toBe('second')
  })
  it('recovers an authenticated session when connectivity returns without reloading', async () => {
    const { result } = renderHook(useAuth, { wrapper })
    grantOfflineAccess('first')
    await act(async () => authListener('SESSION_UNAVAILABLE', null))
    getSession.mockResolvedValueOnce({ data: { session: { user: { id: 'first' } } }, error: null })
    await act(async () => window.dispatchEvent(new Event('online')))
    expect(getSession).toHaveBeenCalledOnce()
    expect(result.current.session.user.id).toBe('first')
    expect(result.current.loading).toBe(false)
    expect(offlineOwner()).toBe('first')
  })
  it('ignores a reconnect response after a newer account signs in', async () => {
    const { result } = renderHook(useAuth, { wrapper })
    let finish
    getSession.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await act(async () => window.dispatchEvent(new Event('online')))
    await act(async () => authListener('SIGNED_IN', { user: { id: 'second' } }))
    await act(async () => finish({ data: { session: { user: { id: 'first' } } }, error: null }))
    expect(result.current.session.user.id).toBe('second')
  })
  it('does not cache a late profile from the previous account', async () => {
    const { result } = renderHook(useAuth, { wrapper })
    let finish
    profileRequest.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await act(async () => authListener('SIGNED_IN', { user: { id: 'first' } }))
    profileRequest.mockResolvedValueOnce({ data: { id: 'second', role: 'user' }, error: null })
    await act(async () => authListener('SIGNED_IN', { user: { id: 'second' } }))
    await act(async () => finish({ data: { id: 'first', role: 'owner' }, error: null }))
    expect(result.current.profile.id).toBe('second')
    expect(result.current.role).toBe('user')
    expect(JSON.parse(localStorage.getItem('lvm_profile_cache')).id).toBe('second')
  })
  it('revokes downloaded material on explicit logout while keeping network failures signed out for remote actions', async () => {
    const { result, unmount } = renderHook(useAuth, { wrapper })
    grantOfflineAccess('first')
    await act(async () => authListener('SESSION_UNAVAILABLE', null))
    expect(offlineOwner()).toBe('first')
    expect(result.current.isLoggedIn).toBe(false)
    await act(async () => authListener('SIGNED_OUT', null))
    expect(offlineOwner()).toBe('')
    unmount()
  })
  it('keeps protected worship routes pending until Supabase reports a session', () => {
    const { result } = renderHook(useAuth, { wrapper })

    expect(result.current).toMatchObject({ loading: true, isLoggedIn: false })
  })

  it.each([
    ['a visitor', null, false],
    ['a worship-team member', { user: { id: 'lvm-musician' } }, true],
  ])('resolves %s from INITIAL_SESSION', async (_scenario, session, loggedIn) => {
    const { result } = renderHook(useAuth, { wrapper })
    await act(async () => authListener('INITIAL_SESSION', session))

    expect(result.current.loading).toBe(false)
    expect(result.current.isLoggedIn).toBe(loggedIn)
    expect(result.current.session).toBe(session)
  })
})
