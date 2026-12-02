import { describe, expect, it } from 'vitest'
import { adjacentReadingSection, DEFAULT_REHEARSAL_NAVIGATION, normalizeRehearsalNavigation, rehearsalKeyAction } from '@lavozmisionera/core/songs/rehearsalNavigation'

describe('shared rehearsal navigation', () => {
  it('preserves song arrows and provides separate page and section keys', () => {
    const preferences = normalizeRehearsalNavigation(null)
    expect(rehearsalKeyAction({ key: 'ArrowRight' }, preferences)).toBe('nextSong')
    expect(rehearsalKeyAction({ key: 'PageDown' }, preferences)).toBe('nextPage')
    expect(rehearsalKeyAction({ key: 'ArrowDown' }, preferences)).toBe('nextSection')
    preferences.bindings.nextSong = ''
    expect(DEFAULT_REHEARSAL_NAVIGATION.bindings.nextSong).toBe('ArrowRight')
  })
  it('accepts unique custom keys, disabled actions and disabled shortcuts', () => {
    const value = normalizeRehearsalNavigation(null)
    value.bindings.nextPage = 'Space'
    value.bindings.previousPage = ''
    value.bindings.nextSection = 'n'
    const preferences = normalizeRehearsalNavigation(value)
    expect(rehearsalKeyAction({ key: ' ' }, preferences)).toBe('nextPage')
    expect(rehearsalKeyAction({ key: 'PageUp' }, preferences)).toBeNull()
    expect(rehearsalKeyAction({ key: 'N' }, preferences)).toBe('nextSection')
    preferences.enabled = false
    expect(rehearsalKeyAction({ key: ' ' }, preferences)).toBeNull()
  })
  it.each([null, [], {}, { bindings: {} }, { bindings: { ...DEFAULT_REHEARSAL_NAVIGATION.bindings, nextPage: 'ArrowRight' } }, { bindings: { ...DEFAULT_REHEARSAL_NAVIGATION.bindings, nextPage: 'Delete' } }])('restores a safe map for invalid or colliding stored preferences: %j', input => {
    expect(normalizeRehearsalNavigation(input)).toEqual(DEFAULT_REHEARSAL_NAVIGATION)
  })
  it.each(['ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'repeat', 'isComposing', 'defaultPrevented'])('ignores %s', flag => {
    expect(rehearsalKeyAction({ key: 'ArrowRight', [flag]: true }, DEFAULT_REHEARSAL_NAVIGATION)).toBeNull()
  })
  it('ignores IME legacy events and unmapped keys', () => {
    expect(rehearsalKeyAction({ key: 'ArrowRight', keyCode: 229 }, DEFAULT_REHEARSAL_NAVIGATION)).toBeNull()
    expect(rehearsalKeyAction({ key: 'Delete' }, DEFAULT_REHEARSAL_NAVIGATION)).toBeNull()
  })
  it('navigates from scroll position, clamps boundaries and handles equal column offsets', () => {
    expect(adjacentReadingSection([], 0, 1)).toBeNull()
    expect(adjacentReadingSection([0, 200, 400], 30, -1)).toBe(0)
    expect(adjacentReadingSection([0, 200, 400], 200, -1)).toBe(0)
    expect(adjacentReadingSection([0, 200, 400], 30, 1)).toBe(1)
    expect(adjacentReadingSection([0, 200, 400], 400, 1)).toBe(2)
    expect(adjacentReadingSection([0, 0, 500], 0, 1)).toBe(1)
    expect(adjacentReadingSection([0, 0, 500], 0, 1, 1)).toBe(2)
    expect(adjacentReadingSection([0, 0, 500], 500, -1, 2)).toBe(1)
  })
})
