import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = resolve(process.env.LVM_REHEARSAL_OUTPUT_DIR || join(root, '../../../test-results/rehearsal-navigation'))
await mkdir(output, { recursive: true })
const report = { head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), sourceSha256: {}, checks: [], physicalPedal: false, productionAccess: false, complete: false }
for (const path of ['src/pages/WorshipModePage.jsx', 'src/pages/worship-mode.css', 'src/features/song-practice/useRehearsalNavigation.js', '../../packages/core/src/songs/rehearsalNavigation.ts']) {
  report.sourceSha256[path] = createHash('sha256').update(await readFile(join(root, path))).digest('hex')
}
const temporary = await mkdtemp(join(root, '.qa-rehearsal-'))
let browser
let server
let page
try {
  await writeFile(join(temporary, 'index.html'), `<!doctype html><html lang="es"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LVM Navegación QA</title><div id="root"></div><script type="module" src="/${basename(temporary)}/entry.jsx"></script></html>`)
  await writeFile(join(temporary, 'entry.jsx'), `
import React from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter,Routes,Route} from 'react-router-dom'
import {SettingsProvider} from '../src/hooks/useSettings'
import {grantOfflineAccess} from '../src/utils/setlists/offlineAccess'
import {offlineSetlists} from '../src/hooks/useOfflineSetlists'
import i18n from '../src/i18n'
import WorshipMode from '../src/pages/WorshipModePage'
import '../src/styles/index.css'
await i18n.changeLanguage('es')
const makeSong=(id,title)=>({id,slug:id,title,artist:'LVM QA',default_key:'C',tempo:null,time_signature:null,chordpro_content:'{title:'+title+'}\\n{key:C}\\n'+Array.from({length:6},(_,section)=>'{start_of_verse:Sección '+(section+1)+'}\\n'+Array.from({length:40},(_,line)=>'[C]Línea original '+(line+1)+' de ensayo [G]local.').join('\\n')+'\\n{end_of_verse}').join('\\n')})
const song=makeSong('qa-alba','QA Alba')
const fixture={id:'qa-navigation',name:'Ensayo QA',serviceDate:null,updatedAt:null,savedAt:'2026-12-01T12:00:00Z',items:[{entryKey:'first',songId:song.id,toKey:'C',notes:null,song,verseLines:null},{entryKey:'return',songId:song.id,toKey:'G',notes:null,song,verseLines:null},{entryKey:'closing',songId:'qa-closing',toKey:'C',notes:null,song:makeSong('qa-closing','QA Cierre'),verseLines:null}]}
if(!(await offlineSetlists.read('qa-reader')).length)await offlineSetlists.save('qa-reader',fixture)
grantOfflineAccess('qa-reader')
window.qaReadCache=async()=>JSON.stringify(await offlineSetlists.read('qa-reader'))
createRoot(document.getElementById('root')).render(<SettingsProvider><MemoryRouter initialEntries={['/worship/fixture?offline=qa-navigation']}><Routes><Route path="/worship/:songIds" element={<WorshipMode/>}/></Routes></MemoryRouter></SettingsProvider>)
`)
  server = await createServer({ root, server: { host: '127.0.0.1', port: 0, strictPort: true, open: false } })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const url = `${origin}/${basename(temporary)}/index.html`
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const errors = []
  await context.route('**/*', route => {
    const request = new URL(route.request().url())
    if (request.origin === origin && !request.pathname.startsWith('/api/')) return route.continue()
    errors.push('Unexpected API or non-local request')
    return route.abort()
  })
  page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url)
  await page.getByRole('heading', { name: 'QA Alba', exact: true }).waitFor()
  const original = await page.evaluate(() => window.qaReadCache())
  const reading = page.getByRole('region', { name: 'Lectura de ensayo', exact: true })
  const settings = page.getByRole('button', { name: 'Open settings', exact: true })
  await settings.click()
  await page.getByRole('combobox', { name: 'Columns', exact: true }).selectOption('1')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await reading.focus()
  report.oneColumnGeometry = await reading.evaluate(node => ({ columnCount: getComputedStyle(node).columnCount, clientWidth: node.clientWidth, scrollWidth: node.scrollWidth, clientHeight: node.clientHeight, scrollHeight: node.scrollHeight }))
  assert.equal(report.oneColumnGeometry.columnCount, 'auto')
  assert.ok(report.oneColumnGeometry.scrollHeight > report.oneColumnGeometry.clientHeight)
  assert.ok(report.oneColumnGeometry.scrollWidth <= report.oneColumnGeometry.clientWidth + 1)
  await page.keyboard.press('PageDown')
  await expect.poll(() => reading.evaluate(node => node.scrollTop)).toBeGreaterThan(10)
  await expect(page.locator('.lvm-worship-position')).toHaveText('1/3')
  await page.keyboard.press('ArrowDown')
  const selected = reading.locator('[aria-current="location"]')
  await expect(selected).toBeFocused()
  const before = await selected.evaluate(node => [...node.parentElement.querySelectorAll('[data-rehearsal-section]')].indexOf(node))
  await page.keyboard.press('ArrowDown')
  assert.equal(await selected.evaluate(node => [...node.parentElement.querySelectorAll('[data-rehearsal-section]')].indexOf(node)), Math.min(5, before + 1))
  report.checks.push('Vertical paging and sequential section selection use the reading viewport')
  await page.screenshot({ path: join(output, 'desktop.png') })

  await settings.click()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.lvm-worship-position')).toHaveText('1/3')
  const nextPage = page.getByRole('combobox', { name: 'Página siguiente', exact: true })
  await expect(nextPage.locator('option[value="ArrowLeft"]')).toHaveJSProperty('disabled', true)
  await nextPage.selectOption('Space')
  await page.getByRole('combobox', { name: 'Sección siguiente', exact: true }).selectOption('n')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await reading.evaluate(node => node.scrollTo(0, 0))
  await reading.focus()
  await page.keyboard.press('Space')
  await expect.poll(() => reading.evaluate(node => node.scrollTop)).toBeGreaterThan(10)
  await page.keyboard.press('n')
  await expect(selected).toBeFocused()
  report.checks.push('Custom Space/N bindings work, collisions are disabled and dialogs retain keyboard control')

  await settings.click()
  await page.getByRole('combobox', { name: 'Columns', exact: true }).selectOption('2')
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await expect.poll(() => reading.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true)
  await reading.evaluate(node => node.scrollTo(0, 0))
  await reading.focus()
  await page.keyboard.press('Space')
  await expect.poll(() => reading.evaluate(node => node.scrollLeft)).toBeGreaterThan(10)
  report.checks.push('Multi-column reading pages horizontally')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.lvm-worship-position')).toHaveText('2/3')
  await expect(page.locator('.lvm-worship-key')).toContainText('Key: G')
  await reading.focus()
  await page.keyboard.press('ArrowRight')
  await page.getByRole('heading', { name: 'QA Cierre', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Previous song', exact: true }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.lvm-worship-position')).toHaveText('3/3')
  await reading.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.lvm-worship-position')).toHaveText('2/3')
  await expect(page.locator('.lvm-worship-key')).toContainText('Key: G')
  report.checks.push('Repeated-song occurrences retain their own key and button focus does not navigate')
  assert.equal(await page.evaluate(() => window.qaReadCache()), original)
  report.checks.push('Navigation leaves the actual IndexedDB rehearsal snapshot unchanged')

  await page.reload()
  await page.getByRole('heading', { name: 'QA Alba', exact: true }).waitFor()
  await settings.click()
  await expect(nextPage).toHaveValue('Space')
  await expect(page.getByRole('combobox', { name: 'Sección siguiente', exact: true })).toHaveValue('n')
  await page.getByRole('checkbox', { name: 'Activar atajos de lectura', exact: true }).uncheck()
  await page.getByRole('button', { name: 'Listo', exact: true }).click()
  await reading.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.lvm-worship-position')).toHaveText('1/3')
  report.checks.push('Bindings survive reload and the off switch disables song shortcuts')

  await page.setViewportSize({ width: 390, height: 844 })
  await settings.click()
  await page.getByRole('combobox', { name: 'Sección siguiente', exact: true }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(output, 'mobile-settings.png') })
  assert.equal(await page.getByRole('dialog', { name: 'Settings', exact: true }).evaluate(node => node.scrollWidth > node.clientWidth), false)
  report.checks.push('Mobile settings remain labelled and fit without horizontal overflow')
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
  assert.ok(basename(temporary).startsWith('.qa-rehearsal-'))
  await rm(temporary, { recursive: true, force: true })
  report.temporarySourceRemoved = true
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
}
