import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useScreenAwake } from '../useScreenAwake'

function lock() {
  const value = new EventTarget()
  value.released = false
  value.release = vi.fn(async () => {
    value.released = true
    value.dispatchEvent(new Event('release'))
  })
  return value
}
const flush = () => act(async () => {})
let visibility
let request
function changeVisibility(next) {
  act(() => { visibility = next; document.dispatchEvent(new Event('visibilitychange')) })
}

beforeEach(() => {
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  request = vi.fn(async () => lock())
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
})
afterEach(() => { cleanup(); delete navigator.wakeLock; vi.restoreAllMocks() })

describe('rehearsal screen-on lease', () => {
  it('requests only for active rehearsal and releases on pause', async () => {
    const sentinel = lock()
    request.mockResolvedValue(sentinel)
    const view = renderHook(({ active }) => useScreenAwake(active), { initialProps: { active: false } })
    await flush()
    expect(request).not.toHaveBeenCalled()
    expect(view.result.current.state).toBe('idle')
    view.rerender({ active: true })
    await flush()
    expect(request).toHaveBeenCalledExactlyOnceWith('screen')
    expect(view.result.current.state).toBe('active')
    view.rerender({ active: false })
    await flush()
    expect(sentinel.release).toHaveBeenCalledTimes(1)
    expect(view.result.current.state).toBe('idle')
  })

  it('releases in the background and reacquires only when visible and still active', async () => {
    const first = lock()
    const second = lock()
    request.mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const view = renderHook(() => useScreenAwake(true))
    await flush()
    changeVisibility('hidden')
    await flush()
    expect(first.release).toHaveBeenCalledTimes(1)
    expect(view.result.current.state).toBe('idle')
    changeVisibility('visible')
    await flush()
    expect(request).toHaveBeenCalledTimes(2)
    expect(view.result.current.state).toBe('active')
    view.unmount()
    await flush()
    expect(second.release).toHaveBeenCalledTimes(1)
    changeVisibility('hidden')
    changeVisibility('visible')
    await flush()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('does not acquire when the page starts hidden', async () => {
    visibility = 'hidden'
    const view = renderHook(() => useScreenAwake(true))
    await flush()
    expect(request).not.toHaveBeenCalled()
    expect(view.result.current.state).toBe('idle')
  })

  it('releases a late lease without replacing a newer active one', async () => {
    let resolve
    const first = lock()
    const second = lock()
    request.mockReturnValueOnce(new Promise(done => { resolve = done })).mockResolvedValueOnce(second)
    const view = renderHook(({ active }) => useScreenAwake(active), { initialProps: { active: true } })
    await flush()
    view.rerender({ active: false })
    view.rerender({ active: true })
    await flush()
    await act(async () => resolve(first))
    expect(first.release).toHaveBeenCalledTimes(1)
    expect(second.release).not.toHaveBeenCalled()
    expect(view.result.current.state).toBe('active')
  })

  it('releases acquisition that completes after unmount', async () => {
    let resolve
    const sentinel = lock()
    request.mockReturnValue(new Promise(done => { resolve = done }))
    const view = renderHook(() => useScreenAwake(true))
    await flush()
    view.unmount()
    await act(async () => resolve(sentinel))
    expect(sentinel.release).toHaveBeenCalledTimes(1)
  })

  it('reports browser revocation and waits for explicit retry instead of looping', async () => {
    const sentinel = lock()
    request.mockResolvedValueOnce(sentinel)
    const view = renderHook(() => useScreenAwake(true))
    await flush()
    act(() => { sentinel.released = true; sentinel.dispatchEvent(new Event('release')) })
    await flush()
    expect(view.result.current.state).toBe('released')
    expect(request).toHaveBeenCalledTimes(1)
    act(() => view.result.current.retry())
    await flush()
    expect(request).toHaveBeenCalledTimes(2)
    expect(view.result.current.state).toBe('active')
  })

  it('reports denied requests without stopping reading and allows retry', async () => {
    request.mockRejectedValueOnce(new Error('NotAllowedError'))
    const view = renderHook(() => useScreenAwake(true))
    await flush()
    expect(view.result.current.state).toBe('unavailable')
    expect(request).toHaveBeenCalledTimes(1)
    act(() => view.result.current.retry())
    await flush()
    expect(view.result.current.state).toBe('active')
  })

  it('handles absent support and a synchronously thrown request', async () => {
    delete navigator.wakeLock
    const unsupported = renderHook(() => useScreenAwake(true))
    await flush()
    expect(unsupported.result.current.state).toBe('unsupported')
    unsupported.unmount()
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => { throw new Error('Denied') } } })
    const denied = renderHook(() => useScreenAwake(true))
    await flush()
    expect(denied.result.current.state).toBe('unavailable')
  })
})
