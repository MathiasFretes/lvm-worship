import { describe, expect, it } from 'vitest'
import { coalescePackageRevalidation, createLatestPackageListing } from '../latestPackageListing'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
describe('native package UI refresh ownership', () => {
  it('does not let an in-flight blocked listing overwrite a successful authorization refresh', async () => {
    const old = deferred<string[]>()
    let reads = 0
    let inventory = 'checking'
    const shown: unknown[] = []
    const listing = createLatestPackageListing({
      inventory: async () => [inventory], isActive: () => true,
      onInventory: rows => shown.push(['inventory', rows]),
      read: blocked => { if (++reads === 1) { blocked(); return old.promise } return Promise.resolve(['culto']) },
      onContent: (rows, blocked) => shown.push(['content', rows, blocked]),
    })
    const previous = listing.refresh()
    await Promise.resolve()
    inventory = 'saved'
    await listing.refresh()
    old.resolve([])
    await previous
    expect(shown).toEqual([['inventory', ['checking']], ['inventory', ['saved']], ['content', ['culto'], false]])
  })
  it('keeps current metadata manageable when content is unreadable and exposes that failure', async () => {
    let inventory: string[] = []
    const listing = createLatestPackageListing({
      inventory: async () => ['unreadable'], isActive: () => true,
      onInventory: rows => { inventory = rows },
      read: async () => { throw new Error('Corrupt local content') }, onContent: () => { throw new Error('Must not announce empty success') },
    })
    await expect(listing.refresh()).rejects.toThrow('Corrupt local content')
    expect(inventory).toEqual(['unreadable'])
  })
  it('ignores a superseded failure', async () => {
    const old = deferred<string[]>()
    let reads = 0
    const listing = createLatestPackageListing({
      inventory: async () => [], isActive: () => true, onInventory: () => {}, onContent: () => {},
      read: async () => ++reads === 1 ? old.promise : [],
    })
    const previous = listing.refresh()
    await Promise.resolve()
    await listing.refresh()
    old.reject(new Error('Old failure'))
    await expect(previous).resolves.toBeUndefined()
  })
  it('does not publish after invalidation or unmount', async () => {
    const pending = deferred<string[]>()
    const shown: unknown[] = []
    const listing = createLatestPackageListing({
      inventory: () => pending.promise, isActive: () => true,
      onInventory: rows => shown.push(rows), onContent: rows => shown.push(rows), read: async () => ['private'],
    })
    const work = listing.refresh()
    listing.invalidate()
    pending.resolve(['private'])
    await work
    expect(shown).toEqual([])
    const inactive = createLatestPackageListing({ inventory: async () => ['private'], isActive: () => false, onInventory: rows => shown.push(rows), onContent: rows => shown.push(rows), read: async () => ['private'] })
    await inactive.refresh()
    expect(shown).toEqual([])
  })
})

describe('foreground permission checks', () => {
  it('coalesces overlapping foreground events into one trailing check without losing freshness', async () => {
    const pending = deferred<void>()
    let calls = 0
    const check = coalescePackageRevalidation(async () => { calls++; if (calls === 1) await pending.promise }, () => true)
    const first = check()
    await Promise.resolve()
    const second = check()
    const third = check()
    expect(calls).toBe(1)
    pending.resolve()
    await Promise.all([first, second, third])
    expect(calls).toBe(2)
    await check()
    expect(calls).toBe(3)
  })
  it('discards trailing checks when the selection is no longer active', async () => {
    const pending = deferred<void>()
    let active = true, calls = 0
    const check = coalescePackageRevalidation(async () => { calls++; await pending.promise }, () => active)
    const first = check()
    await Promise.resolve()
    const trailing = check()
    active = false
    pending.resolve()
    await Promise.all([first, trailing])
    await check()
    expect(calls).toBe(1)
  })
  it('propagates a request failure and permits a later explicit check', async () => {
    let fail = true, calls = 0
    const check = coalescePackageRevalidation(async () => { calls++; if (fail) throw new Error('Denied') }, () => true)
    await expect(check()).rejects.toThrow('Denied')
    fail = false
    await check()
    expect(calls).toBe(2)
  })
})
