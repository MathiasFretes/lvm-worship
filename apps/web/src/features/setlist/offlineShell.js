function waitForStep(start, { signal, timeout, message }) {
  return new Promise((resolve, reject) => {
    let dispose
    let settled = false
    const finish = error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      dispose?.()
      if (error) reject(error)
      else resolve()
    }
    const abort = () => finish(Object.assign(new Error('Offline preparation cancelled'), { name: 'AbortError' }))
    const timer = setTimeout(() => finish(new Error(message)), timeout)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) { abort(); return }
    try {
      dispose = start(() => finish(), finish)
      if (settled) dispose?.()
    } catch (error) { finish(error) }
  })
}

export async function prepareOfflineShell({ signal } = {}) {
  if (signal?.aborted) throw Object.assign(new Error('Offline preparation cancelled'), { name: 'AbortError' })
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) throw new Error('Offline rehearsal is unavailable in this browser')
  await waitForStep((resolve, reject) => {
    navigator.serviceWorker.ready.then(resolve, reject)
  }, { signal, timeout: 15000, message: 'Offline worker unavailable' })
  if (!navigator.serviceWorker.controller) {
    await waitForStep(resolve => {
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })
      return () => navigator.serviceWorker.removeEventListener('controllerchange', resolve)
    }, { signal, timeout: 10000, message: 'Reload to enable offline rehearsal' })
  }
  const assets = [...new Set(performance.getEntriesByType('resource').map(entry => entry.name)
    .filter(value => { const url = new URL(value); return url.origin === location.origin && url.pathname.startsWith('/assets/') }))]
  await waitForStep((resolve, reject) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = ({ data }) => {
      if (data?.ok) resolve()
      else reject(new Error('Could not prepare the offline screen'))
    }
    try {
      navigator.serviceWorker.controller.postMessage({ type: 'PREPARE_REHEARSAL_SHELL', assets }, [channel.port2])
    } catch (error) { channel.port1.close(); channel.port2.close(); throw error }
    return () => { channel.port1.close(); channel.port2.close() }
  }, { signal, timeout: 60000, message: 'Offline preparation timed out' })
}
