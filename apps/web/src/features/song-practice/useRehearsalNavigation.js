import { useCallback, useEffect, useRef, useState } from 'react'
import { adjacentReadingSection, normalizeRehearsalNavigation, rehearsalKeyAction } from '@lavozmisionera/core/songs/rehearsalNavigation'

export const REHEARSAL_NAVIGATION_KEY = 'worship:readingKeys:v1'
const interactive = 'input,textarea,select,button,a[href],[role="button"],[role="textbox"],[role="combobox"],[role="slider"],[role="menu"],[role="listbox"],[role="dialog"],[contenteditable]:not([contenteditable="false"])'

export function useRehearsalNavigation({ contentRef, identity, enabled, onSong, onActivity }) {
  const [preferences, setPreferences] = useState(() => {
    try { return normalizeRehearsalNavigation(JSON.parse(localStorage.getItem(REHEARSAL_NAVIGATION_KEY) || 'null')) }
    catch { return normalizeRehearsalNavigation(null) }
  })
  const [saveError, setSaveError] = useState(false)
  const selected = useRef(null)
  const [sectionIndex, setSectionIndex] = useState(null)
  const clearSelection = useCallback(() => { selected.current = null; setSectionIndex(null) }, [])
  useEffect(clearSelection, [clearSelection, identity])
  useEffect(() => {
    try { localStorage.setItem(REHEARSAL_NAVIGATION_KEY, JSON.stringify(preferences)); setSaveError(false) }
    catch { setSaveError(true) }
  }, [preferences])

  const moveReading = useCallback((kind, direction) => {
    const content = contentRef.current
    if (!content) return
    const horizontal = Number(getComputedStyle(content).columnCount) > 1 && content.scrollWidth > content.clientWidth + 1
    const position = horizontal ? content.scrollLeft : content.scrollTop
    const maximum = Math.max(0, horizontal ? content.scrollWidth - content.clientWidth : content.scrollHeight - content.clientHeight)
    if (kind === 'page') {
      clearSelection()
      const size = horizontal ? content.clientWidth : content.clientHeight
      content.scrollTo({ [horizontal ? 'left' : 'top']: Math.max(0, Math.min(maximum, position + direction * size * 0.9)), behavior: 'instant' })
    } else {
      const sections = [...content.querySelectorAll('[data-rehearsal-section]')]
      const bounds = content.getBoundingClientRect()
      const offsets = sections.map(section => {
        const box = section.getClientRects()[0] || section.getBoundingClientRect()
        return Math.max(0, Math.min(maximum, position + (horizontal ? box.left - bounds.left : box.top - bounds.top)))
      })
      const next = adjacentReadingSection(offsets, position, direction, selected.current)
      if (next == null) return
      selected.current = next
      setSectionIndex(next)
      content.scrollTo({ [horizontal ? 'left' : 'top']: offsets[next], behavior: 'instant' })
      sections[next].focus({ preventScroll: true })
    }
    onActivity?.()
  }, [contentRef, clearSelection, onActivity])

  useEffect(() => {
    if (!enabled) return
    const keydown = event => {
      if (document.visibilityState !== 'visible') return
      const path = event.composedPath?.() || [event.target]
      if (path.some(node => node?.matches?.(interactive) || node?.isContentEditable)) return
      const action = rehearsalKeyAction(event, preferences)
      if (!action) return
      event.preventDefault()
      if (action.endsWith('Song')) { clearSelection(); onSong(action === 'nextSong' ? 1 : -1) }
      else moveReading(action.endsWith('Page') ? 'page' : 'section', action.startsWith('next') ? 1 : -1)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [enabled, preferences, clearSelection, onSong, moveReading])

  return { preferences, setPreferences, saveError, sectionIndex, clearSelection }
}
