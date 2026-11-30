import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { packageKey } from '@lavozmisionera/core/setlists/servicePackages'
import {
  createPackageFileStorage,
  type PackageFiles,
} from '../packageFileStorage'
const key = packageKey({
  userId: '00000000-0000-4000-8000-000000000001',
  churchId: '00000000-0000-4000-8000-000000000011',
  annexId: '00000000-0000-4000-8000-000000000021',
  serviceId: 'culto',
})
const hash = async (text: string) =>
  createHash('sha256').update(text).digest('hex')
function setup() {
  const rows = new Map<string, string>()
  let failed = false,
    quota = 0
  const files: PackageFiles = {
    list: async () => [...rows.keys()],
    read: async (name) => rows.get(name)!,
    remove: async (name) => {
      rows.delete(name)
    },
    size: async () =>
      quota + [...rows.values()].reduce((n, s) => n + Buffer.byteLength(s), 0),
    commit: async (name, text) => {
      rows.set(name + '.part', text)
      if (failed) throw new Error('Disk full')
      rows.set(name, text)
      rows.delete(name + '.part')
    },
  }
  return {
    rows,
    files,
    open: () => createPackageFileStorage(files, hash),
    fail: () => {
      failed = true
    },
    recover: () => {
      failed = false
    },
    overBudget: () => {
      quota = 128 * 1024 * 1024
    },
  }
}
it('commits large chapters outside AsyncStorage and reopens the exact scoped record', async () => {
  const app = setup(),
    store = app.open(),
    raw = 'x'.repeat(3 * 1024 * 1024)
  await store.update(key, () => raw)
  expect(await app.open().read(key)).toBe(raw)
  expect(await store.keys()).toEqual([key])
})
it('failed rename leaves the prior committed package readable after restart', async () => {
  const app = setup()
  await app.open().update(key, () => 'complete revision one')
  app.fail()
  await expect(
    app.open().update(key, () => 'partial revision two'),
  ).rejects.toThrow('Disk full')
  expect(await app.open().read(key)).toBe('complete revision one')
  app.recover()
  await app.open().update(key, () => 'complete revision two')
  expect(await app.open().read(key)).toBe('complete revision two')
  expect(app.rows.size).toBe(1)
})
it('serializes simultaneous updates rather than losing the later mutation', async () => {
  const app = setup(),
    store = app.open()
  await store.update(key, () => 'a')
  await Promise.all([
    store.update(key, (v) => v + 'b'),
    store.update(key, (v) => v + 'c'),
  ])
  expect(await store.read(key)).toBe('abc')
})
it('persists deletion and allows cleanup while over budget', async () => {
  const app = setup(),
    store = app.open()
  await store.update(key, () => 'private content')
  app.overBudget()
  await expect(store.update(key, () => 'more content')).rejects.toMatchObject({
    name: 'StorageError',
  })
  await store.update(key, () => null)
  expect(await app.open().read(key)).toBeNull()
  expect(await app.open().keys()).toEqual([])
})
it('rejects a corrupted file scope instead of opening a different account', async () => {
  const app = setup()
  await app.open().update(key, () => 'own package')
  const [name, raw] = [...app.rows.entries()][0]
  app.rows.set(name, raw.replace('000000000001', '000000000002'))
  await expect(app.open().read(key)).rejects.toThrow('scope mismatch')
})
