import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
const require = createRequire(new URL('../../../../LVM Service/package.json', import.meta.url))
const { chromium, expect } = require('@playwright/test')
const root = fileURLToPath(new URL('../', import.meta.url))
const out = fileURLToPath(new URL('../../../test-results/annex-workspace/', import.meta.url))
await mkdir(out, { recursive: true })
const c = '00000000-0000-4000-8000-000000000011', a = '00000000-0000-4000-8000-000000000012', id = '00000000-0000-4000-8000-000000000013'
const row = { id, sourceSongId: id, revision: 1, document: { name: 'Acústico QA', genre: 'Adoración', preparation: 'new', links: [], song: { songId: id, title: 'Canción de prueba original', key: 'G', arrangement: [1], sections: [{ kind: 'verse', label: 'Estrofa', lines: [{ text: '😀 [literal] Cantamos en comunidad', chords: [{ symbol: 'G/B', index: 3 }] }] }] } } }
const props = { userId: 'qa-musician', churchId: c, annexId: a, serviceId: 'qa-service' }
const context = { schemaVersion: '0.1', serviceId: props.serviceId, title: 'Culto de ensayo QA', startsAt: '2026-11-30T18:00:00-03:00', setlistId: 'set-a', name: 'Música' }
const es = JSON.parse(await readFile(new URL('../src/i18n/locales/es/pages.json', import.meta.url)))
const entry = `import React from 'react'; import {createRoot} from 'react-dom/client'; import i18next from 'i18next'; import {initReactI18next} from 'react-i18next'; import Workspace from '/src/features/setlist/AnnexServiceWorkspace.jsx'; import '/src/styles/index.css'; i18next.use(initReactI18next).init({lng:'es',resources:{es:{pages:${JSON.stringify(es)},common:{loading:'Cargando…'}}}}).then(()=>createRoot(document.getElementById('root')).render(React.createElement(Workspace,${JSON.stringify(props)})));`
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'qa-workspace-fixture', configureServer(s) { s.middlewares.use(async (req, res, next) => {
  if (req.url === '/__qa') { res.setHeader('Content-Type', 'text/html'); res.end(await s.transformIndexHtml('/__qa', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__qa-entry.jsx"></script></body></html>')); return }
  next()
}) }, resolveId(id) { if (id === '/__qa-entry.jsx') return id }, load(id) { if (id === '/__qa-entry.jsx') return entry } }] })
await server.listen()
const origin = `http://127.0.0.1:${server.httpServer.address().port}`
const browser = await chromium.launch({ headless: true })
const errors = [], writes = []
let exchange = { context, annexId: a, revision: 0, serviceRevision: 1, canPrepare: true, plan: null }
try {
 const browserContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
 await browserContext.route('**/api/**', async route => {
  const path = new URL(route.request().url()).pathname
  let json = []
  if (path.endsWith('/get_service_offline_settings')) json = { church_id: c, annex_id: a, service_id: props.serviceId }
  else if (path.endsWith('/list_song_arrangements') || path.endsWith('/get_song_arrangement_versions')) json = [row]
  else if (path.endsWith('/save_worship_arrangements')) {
   const body = route.request().postDataJSON(); writes.push(body)
   const page = browserContext.pages()[0]
   const pending = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('lvm.worship.connected.v1:')))).pending)
   assert.equal(body.p_operation_id, pending.id)
   exchange = { ...exchange, revision: 1, plan: pending.input.plan }; json = exchange
  } else if (path.endsWith('/worship')) json = exchange
  await route.fulfill({ json })
 })
 const page = await browserContext.newPage(); page.on('pageerror', error => errors.push(error.message))
 await page.goto(`${origin}/__qa`)
 await page.getByRole('button', { name: 'Cargar arreglos' }).click()
 await page.getByRole('button', { name: 'Acústico QA · Canción de prueba original' }).click()
 await page.getByRole('button', { name: 'Acústico QA · versión 1' }).click()
 await page.getByRole('button', { name: 'Agregar esta versión' }).click()
 await expect(page.getByRole('combobox')).toHaveCount(1)
 const second = await browserContext.newPage(); await second.goto(`${origin}/__qa`)
 await expect(second.getByRole('combobox')).toHaveCount(1)
 await Promise.all([page.getByRole('button', { name: 'Duplicar', exact: true }).click(), second.getByRole('button', { name: 'Duplicar', exact: true }).click()])
 await expect(page.getByRole('combobox')).toHaveCount(3); await expect(second.getByRole('combobox')).toHaveCount(3)
 await second.close()
 await page.getByRole('combobox').nth(1).selectOption('A')
 await page.reload(); await expect(page.getByRole('combobox')).toHaveCount(3)
 await expect(page.getByRole('combobox').nth(1)).toHaveValue('A')
 await page.getByRole('button', { name: 'Enviar a revisión' }).click()
 await expect.poll(() => writes.length).toBe(1)
 assert.deepEqual(writes[0].p_selections.map(row => row.key), ['G', 'A', 'G'])
 await page.screenshot({ path: `${out}/desktop.png`, fullPage: true })
 await page.setViewportSize({ width: 390, height: 844 })
 await page.screenshot({ path: `${out}/mobile.png`, fullPage: true })
 await page.getByRole('searchbox', { name: 'Buscar canciones comunes', exact: true }).scrollIntoViewIfNeeded()
 const box = await page.getByRole('searchbox', { name: 'Buscar canciones comunes', exact: true }).boundingBox()
 assert.ok(box.y >= 0 && box.y + box.height <= 844, 'The bottom catalog must remain reachable on mobile')
 await page.screenshot({ path: `${out}/mobile-catalog.png`, fullPage: true })
 assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
 assert.deepEqual(errors, [])
 await writeFile(`${out}/results.json`, JSON.stringify({ passed: true, realBrowser: true, backend: 'fixture only', twoTabEditsPreserved: true, restoredKeys: ['G', 'A', 'G'], productionAccess: false }, null, 2))
 console.log(`PASS annex workspace browser fixture and two-tab Web Locks: ${out}`)
} finally { await browser.close(); await server.close() }
