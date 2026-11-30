import { afterEach, describe, expect, it, vi } from 'vitest'
import { prepareOfflineShell } from '../offlineShell'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('offline screen preparation cancellation', () => {
  it('releases the wait when the service worker never becomes ready', async () => {
    vi.stubEnv('PROD', true)
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { serviceWorker: { ready: new Promise(() => {}) } })
    const controller = new AbortController()
    const result = prepareOfflineShell({ signal: controller.signal })
    const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await rejected
    expect(vi.getTimerCount()).toBe(0)
  })

  it('removes the controller listener when cancelled before the worker takes control', async () => {
    vi.stubEnv('PROD', true)
    vi.useFakeTimers()
    const worker = Object.assign(new EventTarget(), { ready: Promise.resolve(), controller: null })
    const added = vi.spyOn(worker, 'addEventListener')
    const removed = vi.spyOn(worker, 'removeEventListener')
    vi.stubGlobal('navigator', { serviceWorker: worker })
    const controller = new AbortController()
    const result = prepareOfflineShell({ signal: controller.signal })
    await vi.waitFor(() => expect(added).toHaveBeenCalledWith('controllerchange', expect.any(Function), { once: true }))
    const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await rejected
    expect(removed).toHaveBeenCalledWith('controllerchange', expect.any(Function))
    expect(vi.getTimerCount()).toBe(0)
  })

  it('closes message ports and ignores a late acknowledgement after cancellation', async () => {
    vi.stubEnv('PROD', true)
    vi.useFakeTimers()
    let ports
    vi.stubGlobal('MessageChannel', class {
      constructor() {
        this.port1 = { close: vi.fn(), onmessage: null }
        this.port2 = { close: vi.fn() }
        ports = this
      }
    })
    vi.stubGlobal('performance', { getEntriesByType: () => [], now: () => 0 })
    const posted = vi.fn()
    vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve(), controller: { postMessage: posted } } })
    const controller = new AbortController()
    const result = prepareOfflineShell({ signal: controller.signal })
    await vi.waitFor(() => expect(posted).toHaveBeenCalledOnce())
    const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await rejected
    ports.port1.onmessage({ data: { ok: true } })
    expect(ports.port1.close).toHaveBeenCalledOnce()
    expect(ports.port2.close).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })
})
