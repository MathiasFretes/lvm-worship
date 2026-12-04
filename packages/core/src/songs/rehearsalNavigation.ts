export const REHEARSAL_ACTIONS = ['previousSong', 'nextSong', 'previousPage', 'nextPage', 'previousSection', 'nextSection'] as const
export type RehearsalAction = typeof REHEARSAL_ACTIONS[number]
export const REHEARSAL_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Space', 'Enter', 'Home', 'End', 'n', 'p', 'j', 'k'] as const
export type RehearsalKey = typeof REHEARSAL_KEYS[number] | ''
export type RehearsalNavigation = { enabled: boolean; bindings: Record<RehearsalAction, RehearsalKey> }
export const DEFAULT_REHEARSAL_NAVIGATION: RehearsalNavigation = {
  enabled: true,
  bindings: { previousSong: 'ArrowLeft', nextSong: 'ArrowRight', previousPage: 'PageUp', nextPage: 'PageDown', previousSection: 'ArrowUp', nextSection: 'ArrowDown' },
}

export function normalizeRehearsalNavigation(value: unknown): RehearsalNavigation {
  const fallback = () => ({ enabled: true, bindings: { ...DEFAULT_REHEARSAL_NAVIGATION.bindings } })
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback()
  const input = value as Partial<RehearsalNavigation>
  if (!input.bindings || typeof input.bindings !== 'object' || Array.isArray(input.bindings)) return fallback()
  const bindings = {} as RehearsalNavigation['bindings']
  const used = new Set<string>()
  for (const action of REHEARSAL_ACTIONS) {
    const key = input.bindings[action]
    if (typeof key !== 'string' || (key !== '' && !REHEARSAL_KEYS.includes(key as typeof REHEARSAL_KEYS[number])) || (key && used.has(key))) return fallback()
    bindings[action] = key
    if (key) used.add(key)
  }
  return { enabled: typeof input.enabled === 'boolean' ? input.enabled : true, bindings }
}

/** Only unmodified, deliberate key presses can control rehearsal. */
export function rehearsalKeyAction(event: {
  key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean;
  repeat?: boolean; isComposing?: boolean; defaultPrevented?: boolean; keyCode?: number;
}, preferences: RehearsalNavigation): RehearsalAction | null {
  if (!preferences.enabled || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat || event.isComposing || event.defaultPrevented || event.keyCode === 229) return null
  const key = event.key === ' ' ? 'Space' : event.key.length === 1 ? event.key.toLowerCase() : event.key
  return REHEARSAL_ACTIONS.find(action => preferences.bindings[action] !== '' && preferences.bindings[action] === key) || null
}

/** Section positions are in document order; equal offsets occur in columns. */
export function adjacentReadingSection(offsets: number[], position: number, direction: number, selected: number | null = null): number | null {
  if (!offsets.length) return null
  if (selected != null && selected >= 0 && selected < offsets.length) return Math.max(0, Math.min(offsets.length - 1, selected + Math.sign(direction)))
  let current = 0
  for (let index = 0; index < offsets.length; index++) {
    if (offsets[index] <= position + 1) {
      if (offsets[index] > offsets[current] + 1) current = index
    }
    else break
  }
  if (direction < 0 && offsets[current] < position - 1) return current
  return Math.max(0, Math.min(offsets.length - 1, current + Math.sign(direction)))
}
