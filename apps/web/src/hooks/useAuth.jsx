import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { hasMinRole as checkHasMinRole } from '../lib/roles'
import { reconcileOfflineAccess } from '../utils/setlists/offlineAccess'

const AuthContext = createContext(null)

const PROFILE_CACHE_KEY = 'lvm_profile_cache'

function getCachedProfile() {
  try {
    const cached = localStorage.getItem(PROFILE_CACHE_KEY)
    return cached ? JSON.parse(cached) : null
  } catch { return null }
}

function writeCachedProfile(profile) {
  try {
    if (profile) localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile))
    else localStorage.removeItem(PROFILE_CACHE_KEY)
  } catch {}
}

export function AuthProvider({ children }) {
  // Single state object so session + profileLoading are always updated atomically,
  // preventing a transient render where session is set but profileLoading is still false.
  // Profile is seeded from localStorage so the navbar avatar renders on first paint,
  // eliminating the flash/shift when returning to the tab.
  const [authState, setAuthState] = useState(() => ({
    session: undefined, // undefined = not yet initialised
    profile: getCachedProfile(),
    profileLoading: false,
  }))

  const { session, profile } = authState
  const currentAccount = useRef(undefined)

  useEffect(() => {
    let ignore = false
    let generation = 0
    let reconnect = 0

    function receiveSession(_event, newSession) {
      if (ignore) return
      const received = ++generation
      currentAccount.current = newSession?.user?.id
      reconcileOfflineAccess(_event, newSession)
      if (newSession) {
        // Keep the existing (cached) profile while re-fetching so the navbar
        // avatar doesn't vanish on tab refocus / token refresh.
        // Only mark profileLoading when there is no profile to show yet.
        setAuthState(prev => ({
          session: newSession,
          profile: prev.profile?.id === newSession.user.id ? prev.profile : null,
          profileLoading: prev.profile?.id !== newSession.user.id,
        }))
        fetchProfile(newSession.user.id, () => ignore || received !== generation)
      } else {
        // Signed out — clear the cache so a subsequent visitor doesn't see
        // stale avatar data.
        writeCachedProfile(null)
        setAuthState({ session: null, profile: null, profileLoading: false })
      }
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (generation > 0 && ['INITIAL_SESSION', 'SESSION_UNAVAILABLE'].includes(event)) return
      receiveSession(event, newSession)
    })
    async function recoverOnlineSession() {
      const started = generation, request = ++reconnect
      try {
        const result = await supabase.auth.getSession()
        if (!ignore && started === generation && request === reconnect) receiveSession(result.error ? 'SESSION_UNAVAILABLE' : 'INITIAL_SESSION', result.data?.session || null)
      } catch {
        if (!ignore && started === generation && request === reconnect) receiveSession('SESSION_UNAVAILABLE', null)
      }
    }
    window.addEventListener('online', recoverOnlineSession)

    return () => {
      ignore = true
      window.removeEventListener('online', recoverOnlineSession)
      subscription.unsubscribe()
    }
  }, [])

  async function fetchProfile(userId, isStale = () => false) {
    const { data: userData, error: userError } = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .single()

    if (isStale() || currentAccount.current !== userId) return
    const newProfile = (!userError && userData) ? userData : null
    // Persist the freshly-fetched profile so the next page load / tab refocus
    // can render it immediately without waiting for this round-trip.
    writeCachedProfile(newProfile)
    // Atomically set profile + clear profileLoading in one update
    setAuthState(prev => ({
      ...prev,
      profile: newProfile,
      profileLoading: false,
    }))
  }

  const role = profile?.role || 'user'

  const hasMinRole = useCallback(
    (minRole) => checkHasMinRole(role, minRole),
    [role]
  )

  const value = {
    session,
    profile,
    loading: authState.session === undefined || authState.profileLoading,
    isLoggedIn: !!session,
    // Legacy fields kept for backward compat
    isEditor: ['admin', 'editor', 'owner'].includes(role),
    refreshProfile: () => session && fetchProfile(session.user.id),
    // New role system
    role,
    isOwner: role === 'owner',
    isAdmin: checkHasMinRole(role, 'admin'),
    isEditorRole: checkHasMinRole(role, 'editor'),
    hasMinRole,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    return {
      session: null,
      profile: null,
      loading: false,
      isLoggedIn: false,
      isEditor: false,
      refreshProfile: () => {},
      role: 'user',
      isOwner: false,
      isAdmin: false,
      isEditorRole: false,
      hasMinRole: () => false,
    }
  }
  return ctx
}
