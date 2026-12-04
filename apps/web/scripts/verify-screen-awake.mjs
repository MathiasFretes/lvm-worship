import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = resolve(process.env.LVM_SCREEN_AWAKE_OUTPUT_DIR || join(root, '../../../test-results/screen-awake'))
await mkdir(output, { recursive: true })
const report = {
  head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceSha256: {}, checks: [], physical: false, productionAccess: false, complete: false,
}
for (const path of ['src/features/song-practice/useScreenAwake.js', 'src/features/song-practice/SongPracticeWorkspace.jsx']) {
  report.sourceSha256[path] = createHash('sha256').update(await readFile(join(root, path))).digest('hex')
}
const temporary = await mkdtemp(join(root, '.qa-screen-awake-'))
let server
let browser
let page
try {
  await writeFile(join(temporary, 'index.html'), `<!doctype html><html lang="es"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LVM Ensayo QA</title><div id="root"></div><script type="module" src="/${basename(temporary)}/entry.jsx"></script></html>`)
  await writeFile(join(temporary, 'entry.jsx'), `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { SettingsProvider } from '../src/hooks/useSettings'
import i18n from '../src/i18n'
import SongPracticeWorkspace from '../src/features/song-practice/SongPracticeWorkspace'
import '../src/styles/index.css'
await i18n.changeLanguage('es')
const parsed = { meta: { title: 'Ensayo local QA' }, blocks: [] }
function App() {
  const [open, setOpen] = React.useState(true)
  return <SettingsProvider><MemoryRouter><button onClick={() => setOpen(false)}>Salir del ensayo QA</button>{open && <SongPracticeWorkspace songId="qa-awake" parsed={parsed} baseKey="C" toKey="C" onKeyChange={() => {}} chordStyle="letters" showChords isNarrow={innerWidth < 600}>{() => <section className="songpage__sheet"><h1>Ensayo local QA</h1>{Array.from({ length: 120 }, (_, i) => <p key={i}>Línea original de ensayo {i + 1}</p>)}</section>}</SongPracticeWorkspace>}</MemoryRouter></SettingsProvider>
}
createRoot(document.getElementById('root')).render(<App />)
`)
  server = await createServer({ root, server: { host: '127.0.0.1', port: 0, strictPort: true, open: false } })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const url = `${origin}/${basename(temporary)}/index.html`
  browser = await chromium.launch({ headless: true })
  const errors = []
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['screen-wake-lock'] })
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    errors.push('Unexpected non-local request')
    return route.abort()
  })
  await context.addInitScript(() => {
    localStorage.setItem('lvm.uiLanguage', 'es')
    window.qaLeases = []
    const request = navigator.wakeLock.request.bind(navigator.wakeLock)
    navigator.wakeLock.request = async type => {
      const lease = await request(type)
      window.qaLeases.push(lease)
      return lease
    }
  })
  page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url)
  await page.getByRole('heading', { name: 'Ensayo local QA' }).waitFor()
  const tool = name => page.locator('details').filter({ has: page.locator('summary').filter({ hasText: name }) })
  await tool('Desplazar').locator('summary').click()
  const checkbox = page.getByRole('checkbox', { name: 'Mantener la pantalla encendida durante el ensayo', exact: true })
  await expect(checkbox).toBeEnabled()
  await checkbox.check()
  await expect(page.getByRole('status')).toContainText('La protección está preparada')
  await page.getByRole('button', { name: 'Iniciar desplazamiento', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('La pantalla se mantendrá encendida')
  assert.equal(await page.evaluate(() => window.qaLeases.length), 1)
  assert.equal(await page.evaluate(() => window.qaLeases[0].released), false)
  await page.screenshot({ path: join(output, 'desktop.png') })
  await page.locator('.song-practice__scroll-player').getByRole('button', { name: 'Pausar desplazamiento', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.qaLeases[0].released)).toBe(true)
  await expect(page.getByRole('status')).toContainText('La protección está preparada')
  report.checks.push('Real Chromium API acquires for scrolling and releases on explicit pause')

  await page.reload()
  await page.getByRole('heading', { name: 'Ensayo local QA' }).waitFor()
  await tool('Desplazar').locator('summary').click()
  await expect(checkbox).toBeChecked()
  assert.equal(await page.evaluate(() => window.qaLeases.length), 0)
  report.checks.push('Preference survives reload without acquiring before rehearsal')
  await tool('Dividir en columnas').locator('summary').click()
  await page.getByRole('button', { name: 'Pantalla completa', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('La pantalla se mantendrá encendida')
  await page.getByRole('button', { name: 'Salir de pantalla completa', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.qaLeases[0].released)).toBe(true)
  report.checks.push('Full screen acquires and leaving full screen releases')
  await page.getByRole('button', { name: 'Iniciar desplazamiento', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('La pantalla se mantendrá encendida')
  await page.getByRole('button', { name: 'Salir del ensayo QA', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.qaLeases.every(lease => lease.released))).toBe(true)
  report.checks.push('Unmount releases every real browser lease')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByRole('heading', { name: 'Ensayo local QA' }).waitFor()
  await page.getByRole('button', { name: 'Herramientas de la canción', exact: true }).click()
  await page.getByRole('dialog').locator('details').filter({ has: page.locator('summary').filter({ hasText: 'Desplazar' }) }).locator('summary').click()
  await expect(checkbox).toBeChecked()
  await page.screenshot({ path: join(output, 'mobile.png') })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  report.checks.push('Labelled mobile control, persisted setting and no horizontal overflow')

  const deniedContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: [] })
  await deniedContext.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    errors.push('Unexpected non-local request')
    return route.abort()
  })
  const denied = await deniedContext.newPage()
  denied.on('pageerror', error => errors.push(error.message))
  await denied.goto(url)
  assert.equal(await denied.evaluate(async () => (await navigator.permissions.query({ name: 'screen-wake-lock' })).state), 'denied')
  await denied.locator('details').filter({ has: denied.locator('summary').filter({ hasText: 'Desplazar' }) }).locator('summary').click()
  await denied.getByRole('checkbox', { name: 'Mantener la pantalla encendida durante el ensayo', exact: true }).check()
  await denied.getByRole('button', { name: 'Iniciar desplazamiento', exact: true }).click()
  await expect(denied.getByRole('status')).toContainText('No se pudo mantener la pantalla encendida')
  await expect(denied.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible()
  await expect(denied.getByRole('heading', { name: 'Ensayo local QA' })).toBeVisible()
  report.checks.push('Real denied permission reports failure and retains reading and retry controls')
  assert.deepEqual(errors, [])
  report.complete = true
} catch (error) {
  report.error = error.message
  if (page && !page.isClosed()) await page.screenshot({ path: join(output, 'failure.png') }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  await server?.close()
  assert.equal(dirname(temporary), resolve(root))
  assert.ok(basename(temporary).startsWith('.qa-screen-awake-'))
  await rm(temporary, { recursive: true, force: true })
  report.temporarySourceRemoved = true
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
}
