export type LatestPackageListing = { refresh(): Promise<void>; invalidate(): void }

/** Foreground events during a request require one fresh trailing permission check. */
export function coalescePackageRevalidation(run: () => Promise<void>, isActive: () => boolean): () => Promise<void> {
  let current: Promise<void> | null = null
  let again = false
  return () => {
    if (!isActive()) return Promise.resolve()
    if (current) { again = true; return current }
    current = Promise.resolve().then(async () => {
      do {
        again = false
        if (!isActive()) return
        await run()
      } while (again && isActive())
    }).finally(() => { current = null })
    return current
  }
}

/** A newer authorization refresh owns the UI even when an older read finishes last. */
export function createLatestPackageListing<Inventory, Content>(options: {
  inventory(): Promise<Inventory[]>
  read(onBlocked: () => void): Promise<Content[]>
  isActive(): boolean
  onInventory(rows: Inventory[]): void
  onContent(rows: Content[], blocked: boolean): void
}): LatestPackageListing {
  let revision = 0
  return {
    invalidate() { revision++ },
    async refresh() {
      const current = ++revision
      const active = () => current === revision && options.isActive()
      try {
        const inventory = await options.inventory()
        if (!active()) return
        options.onInventory(inventory)
        let blocked = false
        const content = await options.read(() => { blocked = true })
        if (active()) options.onContent(content, blocked)
      } catch (error) {
        if (active()) throw error
      }
    },
  }
}
