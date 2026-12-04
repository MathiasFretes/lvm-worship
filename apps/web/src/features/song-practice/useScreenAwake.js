import { useEffect, useState } from 'react'

/** The browser owns the lease; acquisition can finish after the reader exits. */
export function useScreenAwake(active) {
  const supported = typeof navigator.wakeLock?.request === 'function'
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState(supported ? 'idle' : 'unsupported')

  useEffect(() => {
    const changed = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', changed)
    return () => document.removeEventListener('visibilitychange', changed)
  }, [])

  useEffect(() => {
    if (!supported || !active || !visible) {
      setState(supported ? 'idle' : 'unsupported')
      return
    }
    let cancelled = false
    let sentinel
    const released = () => { if (!cancelled) setState('released') }
    const release = lock => { Promise.resolve().then(() => lock.release()).catch(() => {}) }
    setState('requesting')
    Promise.resolve().then(() => cancelled ? null : navigator.wakeLock.request('screen')).then(lock => {
      if (!lock) return
      if (cancelled) { release(lock); return }
      sentinel = lock
      lock.addEventListener('release', released)
      setState(lock.released ? 'released' : 'active')
    }).catch(() => { if (!cancelled) setState('unavailable') })
    return () => {
      cancelled = true
      if (sentinel) {
        sentinel.removeEventListener('release', released)
        release(sentinel)
      }
    }
  }, [supported, active, visible, attempt])

  return { state, retry: () => setAttempt(value => value + 1) }
}
