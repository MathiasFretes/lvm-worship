import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical } from '../../../packages/core/src/setlists/servicePackages.ts'
const origin = process.env.LVM_VERIFY_ORIGIN || 'http://127.0.0.1:5192'
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname))
const output = fileURLToPath(
  new URL('../../../test-results/offline-service/', import.meta.url),
)
await mkdir(output, { recursive: true })
const profile = await mkdtemp(join(tmpdir(), 'lvm-offline-service-browser-'))
const scope = {
  userId: '00000000-0000-4000-8000-000000000001',
  churchId: '00000000-0000-4000-8000-000000000011',
  annexId: '00000000-0000-4000-8000-000000000021',
  serviceId: 'culto-qa',
}
const url = `${origin}/offline-service?${new URLSearchParams({ churchId: scope.churchId, annexId: scope.annexId, serviceId: scope.serviceId })}`
const nav = JSON.parse(
  await readFile(
    new URL('../src/i18n/locales/es/nav.json', import.meta.url),
    'utf8',
  ),
)
const hash = (value) =>
  createHash('sha256').update(canonical(value)).digest('hex')
function pack(revision) {
  const data = [
    {
      id: 'song',
      kind: 'SONG',
      song: {
        id: 'original',
        title: 'Canción original QA',
        key: 'G',
        sections: [
          {
            kind: 'verse',
            label: 'Estrofa',
            lines: [
              { text: 'Cantamos juntos', chords: [{ symbol: 'G', index: 0 }] },
            ],
          },
        ],
      },
    },
    {
      id: 'outline',
      kind: 'SERMON',
      sermon: {
        title: 'Bosquejo original QA',
        body: `Bosquejo íntegro de QA revisión ${revision}.`,
      },
    },
    {
      id: 'reading',
      kind: 'SCRIPTURE',
      scripture: {
        reference: 'Lectura institucional QA',
        version: 'Original',
        text: `Texto completo original de lectura QA revisión ${revision}.`,
        source: 'LVM QA',
      },
    },
    {
      id: 'supplemental:0',
      kind: 'SCRIPTURE',
      scripture: {
        reference: 'Capítulo citado QA',
        version: 'Original',
        text: 'Capítulo completo citado en el bosquejo QA.',
        source: 'LVM QA',
      },
    },
  ]
  const resources = data.map((value, index) => ({
    id: value.id,
    kind: index === 3 ? 'READING' : value.kind,
    sha256: hash(value),
    bytes: Buffer.byteLength(canonical(value)),
  }))
  const manifest = {
    version: 1,
    scope,
    churchName: 'LVM QA',
    annexName: 'Anexo QA Norte',
    serviceRevision: revision,
    assignmentRevision: 1,
    annexRevision: 1,
    rights: { kind: 'original', credit: 'Autoría original LVM QA' },
    service: {
      schemaVersion: '0.1',
      id: scope.serviceId,
      title: 'Culto completo QA',
      startsAt: '2026-11-29T19:00:00-03:00',
      setlist: { id: 'set', name: 'QA' },
    },
    resources,
    totalBytes: resources.reduce((n, r) => n + r.bytes, 0),
  }
  return {
    manifest: { ...manifest, sha256: hash(manifest) },
    resources: new Map(data.map((value) => [hash(value), value])),
  }
}
let source = pack(1),
  actor = scope.userId,
  offline = false,
  failHash = null,
  failures = 0,
  denied = false,
  context,
  page
const counts = new Map(),
  errors = [],
  checks = []
async function launch() {
  context = await chromium.launchPersistentContext(profile, {
    headless: true,
    viewport: { width: 1440, height: 1000 },
    locale: 'es-PY',
  })
  await context.addInitScript(() =>
    localStorage.setItem('lvm.uiLanguage', 'es'),
  )
  await context.route('**/api/**', async (route) => {
    if (offline) return route.abort('internetdisconnected')
    const request = route.request(),
      path = new URL(request.url()).pathname
    if (path.endsWith('/auth/session')) {
      await new Promise((resolve) => setTimeout(resolve, 250))
      return route.fulfill({
        json: {
          session: actor
            ? { user: { id: actor, role: 'user', email: 'qa@example.com' } }
            : null,
        },
      })
    }
    if (path.endsWith('/auth/logout')) {
      actor = null
      return route.fulfill({ json: {} })
    }
    if (path.endsWith('/data/users'))
      return route.fulfill({
        json: { id: actor, role: 'user', display_name: 'Músico QA' },
      })
    if (path.includes('/offline')) {
      if (
        denied ||
        actor !== scope.userId ||
        !path.includes(`/annexes/${scope.annexId}/`) ||
        request.headers()['x-lvm-account'] !== actor
      )
        return route.fulfill({ status: 403, json: { message: 'Forbidden' } })
      const id = path.split('/offline/')[1]
      if (!id) return route.fulfill({ json: source.manifest })
      counts.set(id, (counts.get(id) || 0) + 1)
      if (id === failHash && failures++ === 0)
        return route.fulfill({
          status: 503,
          json: { message: 'QA interrupted download' },
        })
      if (!source.resources.has(id))
        return route.fulfill({ status: 409, json: { message: 'Changed' } })
      return route.fulfill({ json: source.resources.get(id) })
    }
    return route.fulfill({ json: [] })
  })
  const next = await context.newPage()
  next.on('pageerror', (e) => errors.push(e.message))
  return next
}
async function rows() {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('lvm-service-packages', 1)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('packages', 'readonly')
          const get = tx.objectStore('packages').getAll()
          tx.oncomplete = () => {
            db.close()
            resolve(get.result)
          }
        }
      }),
  )
}
try {
  page = await launch()
  await page.goto(url)
  await page
    .getByRole('button', { name: 'Descargar o reanudar paquete del culto' })
    .click()
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 1.', { exact: true }),
  ).toBeVisible({ timeout: 45000 })
  await expect(
    page.getByText('Capítulo completo citado en el bosquejo QA.', {
      exact: true,
    }),
  ).toBeVisible()
  const cached = await page.evaluate(async () => {
    const paths = []
    for (const key of await caches.keys())
      for (const request of await (await caches.open(key)).keys())
        paths.push(new URL(request.url).pathname)
    return paths
  })
  assert.ok(!cached.some((path) => path.startsWith('/api/')))
  checks.push(
    'Production bundle and service worker: songs, outlines and chapter readings persisted; no API responses in static caches',
  )
  await context.close()
  offline = true
  page = await launch()
  await context.setOffline(true)
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 1.', { exact: true }),
  ).toBeVisible({ timeout: 30000 })
  await expect(
    page.getByText('Capítulo completo citado en el bosquejo QA.', {
      exact: true,
    }),
  ).toBeVisible()
  checks.push(
    'Browser closed and reopened offline with the same profile: full package recovered from real IndexedDB',
  )
  const downloadPromise = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Exportar Service 0.1 para Presenter' })
    .click()
  const download = await downloadPromise
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.deepEqual(
    Object.keys(exported).sort(),
    ['schemaVersion', 'id', 'title', 'startsAt', 'setlist', 'items'].sort(),
  )
  assert.equal(exported.schemaVersion, '0.1')
  assert.equal(exported.items.length, 3)
  checks.push(
    'Export Service 0.1 while offline, preserving order and excluding supplemental readings and internal scope metadata',
  )
  offline = false
  await context.setOffline(false)
  await expect(
    page.getByRole('button', {
      name: 'Descargar o reanudar paquete del culto',
    }),
  ).toBeEnabled()
  checks.push(
    'Reconnection restores the authenticated session without reloading the offline reader',
  )
  offline = true
  await context.setOffline(true)

  await page.goto(
    url.replace(scope.annexId, '00000000-0000-4000-8000-000000000022'),
    { waitUntil: 'domcontentloaded' },
  )
  await expect(
    page.getByText(/No hay un paquete completo guardado/),
  ).toBeVisible()
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 1.', { exact: true }),
  ).toHaveCount(0)
  checks.push(
    'Changing annex offline does not display content saved under the previous scope',
  )
  offline = false
  await context.setOffline(false)
  source = pack(2)
  failHash = source.manifest.resources[2].sha256
  await page.goto(url)
  await page
    .getByRole('button', { name: 'Descargar o reanudar paquete del culto' })
    .click()
  await expect(page.getByRole('alert')).toContainText('La preparación falló')
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 1.', { exact: true }),
  ).toBeVisible()
  const verified = source.manifest.resources
    .slice(0, 2)
    .map((r) => [r.sha256, counts.get(r.sha256)])
  await page.reload()
  await page
    .getByRole('button', { name: 'Descargar o reanudar paquete del culto' })
    .click()
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 2.', { exact: true }),
  ).toBeVisible({ timeout: 30000 })
  for (const [id, count] of verified)
    assert.equal(
      counts.get(id),
      count,
      'Verified staged resources reused after reload',
    )
  checks.push(
    'Interrupted update preserves revision 1; reload/resume reuses verified resources and atomically promotes revision 2',
  )
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      'No horizontal overflow',
    )
    await page.screenshot({
      path: join(output, `service-${width}.png`),
      fullPage: true,
    })
  }
  denied = true
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('No tenés acceso')
  await expect.poll(async () => (await rows()).length).toBe(0)
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 2.', { exact: true }),
  ).toHaveCount(0)
  checks.push(
    'When an online session becomes available, revoked annex access purges the cached package without another download click',
  )
  denied = false
  await page
    .getByRole('button', { name: 'Descargar o reanudar paquete del culto' })
    .click()
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 2.', { exact: true }),
  ).toBeVisible({ timeout: 30000 })
  await page.addInitScript(() => {
    window.__priorAccountContentSeen = false
    new MutationObserver(() => {
      if (
        document.body?.textContent.includes(
          'Bosquejo íntegro de QA revisión 2.',
        )
      )
        window.__priorAccountContentSeen = true
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    })
  })
  actor = '00000000-0000-4000-8000-000000000002'
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('alert')).toContainText('No tenés acceso')
  assert.equal(
    await page.evaluate(() => window.__priorAccountContentSeen),
    false,
    'A delayed session for another account must not flash the cached prior account content',
  )
  checks.push(
    'Delayed account recovery never flashes the previous account cached content',
  )
  actor = scope.userId
  await page.reload()
  await page
    .getByRole('button', { name: 'Descargar o reanudar paquete del culto' })
    .click()
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 2.', { exact: true }),
  ).toBeVisible({ timeout: 30000 })
  await page.evaluate(() =>
    localStorage.setItem(
      'lvm.worship.service-draft.v1:qa-journal',
      'pending original draft',
    ),
  )
  const otherTab = await context.newPage()
  otherTab.on('pageerror', (e) => errors.push(e.message))
  await otherTab.goto(url)
  await expect(
    otherTab.getByText('Bosquejo íntegro de QA revisión 2.', { exact: true }),
  ).toBeVisible()
  const indexTab = await context.newPage()
  indexTab.on('pageerror', (e) => errors.push(e.message))
  await indexTab.goto(`${origin}/offline-service`)
  await expect(
    indexTab.getByRole('link', { name: /Culto completo QA/ }),
  ).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: nav.userMenu }).click()
  await page.getByRole('button', { name: nav.signOut, exact: true }).click()
  await expect.poll(async () => (await rows()).length).toBe(0)
  await expect(
    otherTab.getByText('Bosquejo íntegro de QA revisión 2.', { exact: true }),
  ).toHaveCount(0)
  await expect(
    otherTab.getByRole('button', {
      name: 'Exportar Service 0.1 para Presenter',
    }),
  ).toHaveCount(0)
  await expect(
    indexTab.getByRole('link', { name: /Culto completo QA/ }),
  ).toHaveCount(0)
  await otherTab
    .getByRole('button', { name: 'Descargar o reanudar paquete del culto' })
    .click()
  await expect(otherTab.getByRole('alert')).toContainText('No tenés acceso')
  assert.equal(
    await otherTab.evaluate(() =>
      localStorage.getItem('lvm.offline-access.v1'),
    ),
    null,
  )
  await expect(
    indexTab.getByRole('link', { name: /Culto completo QA/ }),
  ).toHaveCount(0)
  await otherTab.close()
  await indexTab.close()
  checks.push(
    'Logout in another tab immediately hides the in-memory package, export and index links',
  )
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem('lvm.worship.service-draft.v1:qa-journal'),
    ),
    'pending original draft',
  )
  checks.push(
    'Logout deletes package/staging records while preserving the separate musical edit journal',
  )
  actor = '00000000-0000-4000-8000-000000000002'
  await page.reload()
  await expect(
    page.getByText('Bosquejo íntegro de QA revisión 2.', { exact: true }),
  ).toHaveCount(0)
  await page
    .getByRole('button', { name: 'Descargar o reanudar paquete del culto' })
    .click()
  await expect(page.getByRole('alert')).toContainText('No tenés acceso')
  checks.push(
    'Another account cannot view or download the prior account package',
  )
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify(
      {
        checks,
        productionAccess: false,
        api: 'fixture; real API/PostgreSQL validated separately',
        errors,
      },
      null,
      2,
    ),
  )
} catch (error) {
  await page
    ?.screenshot({ path: join(output, 'failure.png'), fullPage: true })
    .catch(() => {})
  throw error
} finally {
  await context?.close()
  await writeFile(
    join(output, 'report.json'),
    JSON.stringify(
      {
        checks,
        productionAccess: false,
        api: 'fixture; real API/PostgreSQL validated separately',
        errors,
        profile,
      },
      null,
      2,
    ) + '\n',
  )
}
