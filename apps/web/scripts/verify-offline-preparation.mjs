import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const origin = process.env.LVM_OFFLINE_PREVIEW_URL || 'http://127.0.0.1:4183'
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Use an isolated local frontend')
const output = new URL('../../../test-results/offline-preparation/', import.meta.url)
await mkdir(output, { recursive: true })
const owner = 'offline-musician-fixture'
const song = { id: 'offline-song', slug: 'original-qa', title: 'Canción original de QA', artist: 'LVM QA', default_key: 'D', tempo: 72, time_signature: '4/4', is_deleted: false, tags: [] }
const chart = { ...song, chordpro_content: '{start_of_verse}\n[D]Cantamos [G]juntos.\n{end_of_verse}' }
const previous = {
  id: 'offline-sunday', name: 'Ensayo anterior', serviceDate: null, updatedAt: null, savedAt: '2026-11-29T12:00:00Z',
  items: [{ entryKey: 'original', songId: song.id, toKey: 'G', notes: 'Conservar', song: chart, verseLines: null }],
}
const setlist = {
  id: previous.id, name: 'Ensayo actualizado', service_date: null, updated_at: '2026-11-29T13:00:00Z',
  setlist_songs: [{ id: 'first', song_id: song.id, position: 0, notes: null, key_override: 'E', songs: song }],
}
const report = { origin, fixtureSession: true, productionAccess: false, serverWrites: 0, checks: [], errors: [] }
for (let attempt = 0; ; attempt++) {
  try {
    const response = await fetch(origin, { signal: AbortSignal.timeout(2000) })
    assert.ok(response.ok)
    break
  } catch (error) {
    if (attempt >= 39) throw error
    await new Promise(resolve => setTimeout(resolve, 250))
  }
}
const browser = await chromium.launch({ headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PY' })
  await context.addInitScript(() => localStorage.setItem('lvm.uiLanguage', 'es'))
  const page = await context.newPage()
  page.on('pageerror', error => report.errors.push(error.message))
  let releaseChart
  let blockChart = true
  let chartRequested = false
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort()
    if (!url.pathname.startsWith('/api/')) return route.continue()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      report.serverWrites++
      return route.abort()
    }
    let json = []
    if (url.pathname.endsWith('/auth/session')) json = { session: { user: { id: owner } } }
    else if (url.pathname.endsWith('/data/users')) json = { id: owner, role: 'user', display_name: 'Músico QA' }
    else if (url.pathname.endsWith('/data/setlists')) json = url.searchParams.has('id') ? [setlist] : [{ ...setlist, setlist_songs: [{ count: 1 }] }]
    else if (url.pathname.endsWith('/data/songs')) {
      if (url.searchParams.has('id') || url.searchParams.has('slug')) {
        chartRequested = true
        if (blockChart) await new Promise(resolve => { releaseChart = resolve })
        json = [chart]
      } else json = [song]
    }
    if (Array.isArray(json) && request.headers().accept?.includes('vnd.pgrst.object')) json = json[0] || null
    await route.fulfill({ json })
  })
  await page.goto(origin)
  const originalBytes = JSON.stringify({ version: 1, ownerId: owner, setlists: [previous] })
  await page.evaluate(async ({ ownerId, raw }) => {
    localStorage.setItem('lvm.offline-access.v1', JSON.stringify({ version: 1, ownerId }))
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('lvm-rehearsal-downloads', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('accounts')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        const transaction = database.transaction('accounts', 'readwrite')
        transaction.objectStore('accounts').put(raw, ownerId)
        transaction.oncomplete = () => { database.close(); resolve() }
        transaction.onabort = () => { database.close(); reject(transaction.error) }
      }
    })
  }, { ownerId: owner, raw: originalBytes })
  const readSaved = () => page.evaluate(ownerId => new Promise((resolve, reject) => {
    const request = indexedDB.open('lvm-rehearsal-downloads', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('accounts', 'readonly')
      const read = transaction.objectStore('accounts').get(ownerId)
      transaction.oncomplete = () => { database.close(); resolve(read.result) }
      transaction.onabort = () => { database.close(); reject(transaction.error) }
    }
  }), owner)
  await page.goto(`${origin}/setlists/${setlist.id}`)
  await expect(page.getByRole('heading', { name: setlist.name })).toBeVisible({ timeout: 45000 })
  await expect(page.getByRole('link', { name: /Ensayo anterior/ })).toBeVisible()
  await expect(page.getByText(/Repertorios descargados: 1/)).toBeVisible()
  await page.getByRole('button', { name: 'Guardar ensayo', exact: true }).click()
  await expect.poll(() => chartRequested).toBe(true)
  await page.getByRole('button', { name: 'Cancelar preparación de descarga' }).click()
  await expect(page.getByRole('button', { name: 'Guardar ensayo', exact: true })).toBeEnabled()
  assert.equal(await readSaved(), originalBytes, 'Cancelling preserves the exact previous record')
  blockChart = false
  releaseChart()
  await page.waitForTimeout(150)
  assert.equal(await readSaved(), originalBytes, 'A late chart response cannot replace the previous record')
  report.checks.push('Cancel a pending chart request; preserve previous bytes after the late response')
  await page.getByRole('button', { name: 'Guardar ensayo', exact: true }).click()
  await expect(page.getByRole('link', { name: /Ensayo actualizado/ })).toBeVisible()
  const saved = JSON.parse(await readSaved())
  assert.equal(saved.setlists.length, 1)
  assert.equal(saved.setlists[0].items[0].toKey, 'E')
  assert.equal(saved.setlists[0].items[0].song.chordpro_content, chart.chordpro_content)
  report.checks.push('Retry and atomically replace the previous rehearsal with the full chart and requested key')
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect(page.getByRole('link', { name: /Ensayo actualizado/ })).toBeVisible()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal page overflow')
    await page.screenshot({ path: fileURLToPath(new URL(`downloads-${width}.png`, output)), fullPage: true })
    report.checks.push(`Spanish download overview at ${width}px`)
  }
  assert.equal(report.serverWrites, 0)
  assert.deepEqual(report.errors, [])
  await context.close()
} finally {
  await browser.close()
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2) + '\n')
}
console.log(JSON.stringify(report, null, 2))
