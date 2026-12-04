import { describe, expect, it } from 'vitest'
import { createNativePackageAccess } from '../nativePackageAccess'

function setup(raw: string | null = JSON.stringify({ version: 1, active: { original: true }, staging: null })) {
  let value = raw
  const storage = {
    read: async () => value,
    update: async (_key: string, change: (raw: string | null) => string | null) => { value = change(value) },
    keys: async () => ['scope'],
  }
  return { access: createNativePackageAccess(storage), storage, raw: () => value }
}
const active = () => undefined
describe('durable native package access checks', () => {
  it('persists its marker before returning and removes it only after success', async () => {
    const app = setup()
    const attempt = await app.access.begin('scope', 'check-1', active)
    expect(await createNativePackageAccess(app.storage).pending('scope')).toBe(true)
    expect(JSON.parse(app.raw()!).active).toEqual({ original: true })
    await app.access.finish(attempt, true, active)
    expect(await createNativePackageAccess(app.storage).pending('scope')).toBe(false)
  })

  it('keeps the marker through final core promotion and preserves resource content', async () => {
    const app = setup()
    await app.access.begin('scope', 'check-1', active)
    await app.access.coreStorage.update('scope', () => JSON.stringify({ version: 1, active: { revision: 2 }, staging: null }))
    expect(JSON.parse(app.raw()!)).toEqual({ version: 1, active: { revision: 2 }, staging: null, nativeAccessPending: 'check-1' })
  })

  it('restores the previous grant after a network failure, retaining a previous interrupted check', async () => {
    const app = setup()
    const first = await app.access.begin('scope', 'first', active)
    await app.access.finish(first, false, active)
    expect(await app.access.pending('scope')).toBe(false)
    await app.access.begin('scope', 'interrupted', active)
    const next = await app.access.begin('scope', 'retry', active)
    await app.access.finish(next, false, active)
    expect(JSON.parse(app.raw()!).nativeAccessPending).toBe('interrupted')
  })

  it('never lets an older success or rollback clear a newer marker from another instance', async () => {
    const app = setup()
    const older = await app.access.begin('scope', 'old', active)
    const newer = createNativePackageAccess(app.storage)
    await newer.begin('scope', 'new', active)
    await expect(app.access.finish(older, true, active)).rejects.toMatchObject({ status: 409 })
    await app.access.finish(older, false, active)
    expect(JSON.parse(app.raw()!).nativeAccessPending).toBe('new')
  })

  it('creates a scoped empty staging record and permits actual removal', async () => {
    const app = setup(null)
    await app.access.begin('scope', 'first', active)
    expect(JSON.parse(app.raw()!).active).toBeNull()
    await app.access.coreStorage.update('scope', () => null)
    expect(app.raw()).toBeNull()
  })

  it('does not commit when account validation fails inside the transaction', async () => {
    const app = setup()
    const original = app.raw()
    await expect(app.access.begin('scope', 'check', () => { throw new Error('Changed account') })).rejects.toThrow('Changed account')
    expect(app.raw()).toBe(original)
  })

  it.each(['{', '[]', '{"version":1}', '{"version":1,"active":null,"staging":null,"nativeAccessPending":false}'])('fails closed on malformed local metadata %s', async raw => {
    const app = setup(raw)
    await expect(app.access.pending('scope')).rejects.toThrow()
    expect(app.raw()).toBe(raw)
  })
})
