import React, { useRef } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REHEARSAL_NAVIGATION_KEY, useRehearsalNavigation } from '../useRehearsalNavigation'

let navigation
let song
let activity
function Reader({ enabled = true, identity = 'one' }) {
  const contentRef = useRef(null)
  navigation = useRehearsalNavigation({ contentRef, enabled, identity, onSong: song, onActivity: activity })
  return <div><input aria-label="Search" /><button>Action</button><div contentEditable suppressContentEditableWarning><span>Editable child</span></div><div ref={contentRef} aria-label="Reading" tabIndex={0}>
    {[0, 1, 2].map(index => <section data-rehearsal-section key={index} tabIndex={-1}>Section {index}</section>)}
  </div></div>
}
beforeEach(() => {
  localStorage.clear()
  song = vi.fn()
  activity = vi.fn()
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('browser rehearsal navigation', () => {
  it('handles song keys only when enabled and releases its listener on unmount', () => {
    const view = render(<Reader />)
    const key = () => fireEvent.keyDown(window, { key: 'ArrowRight' })
    key()
    expect(song).toHaveBeenCalledExactlyOnceWith(1)
    view.rerender(<Reader enabled={false} />)
    key()
    expect(song).toHaveBeenCalledTimes(1)
    view.unmount()
    key()
    expect(song).toHaveBeenCalledTimes(1)
  })
  it('does not steal events from fields, buttons or descendants of editable content', () => {
    render(<Reader />)
    for (const node of [screen.getByRole('textbox'), screen.getByRole('button'), screen.getByText('Editable child')]) {
      fireEvent.keyDown(node, { key: 'ArrowRight' })
    }
    fireEvent.keyDown(window, { key: 'ArrowRight', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'ArrowRight', repeat: true })
    expect(song).not.toHaveBeenCalled()
  })
  it('does not consume hidden-page or already-handled keys', () => {
    render(<Reader />)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(song).not.toHaveBeenCalled()
  })
  it('pages within the reading viewport and navigates sections without changing the song', () => {
    render(<Reader />)
    const content = screen.getByLabelText('Reading')
    Object.defineProperties(content, { clientHeight: { value: 100 }, scrollHeight: { value: 600 } })
    content.getBoundingClientRect = () => ({ top: 0, left: 0 })
    const scroll = vi.fn(({ top }) => { content.scrollTop = top })
    content.scrollTo = scroll
    const sections = [...content.querySelectorAll('section')]
    sections.forEach((section, index) => { section.getBoundingClientRect = () => ({ top: index * 200 - content.scrollTop, left: 0 }) })
    fireEvent.keyDown(content, { key: 'PageDown' })
    expect(scroll).toHaveBeenLastCalledWith({ top: 90, behavior: 'instant' })
    fireEvent.keyDown(content, { key: 'ArrowDown' })
    expect(scroll).toHaveBeenLastCalledWith({ top: 200, behavior: 'instant' })
    expect(document.activeElement).toBe(sections[1])
    expect(navigation.sectionIndex).toBe(1)
    fireEvent.keyDown(sections[1], { key: 'ArrowDown' })
    expect(scroll).toHaveBeenLastCalledWith({ top: 400, behavior: 'instant' })
    expect(song).not.toHaveBeenCalled()
    expect(activity).toHaveBeenCalledTimes(3)
  })
  it('persists bindings, supports turning them off and resets section selection for another appearance', () => {
    const view = render(<Reader />)
    act(() => navigation.setPreferences(previous => ({ ...previous, enabled: false })))
    expect(JSON.parse(localStorage.getItem(REHEARSAL_NAVIGATION_KEY)).enabled).toBe(false)
    view.unmount()
    render(<Reader identity="two" />)
    expect(navigation.preferences.enabled).toBe(false)
    expect(navigation.sectionIndex).toBeNull()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(song).not.toHaveBeenCalled()
  })
  it('pages horizontally and visits sections sharing the same column in document order', () => {
    render(<Reader />)
    const content = screen.getByLabelText('Reading')
    content.style.columnCount = '2'
    Object.defineProperties(content, { clientWidth: { value: 400 }, scrollWidth: { value: 1200 } })
    content.getBoundingClientRect = () => ({ top: 0, left: 0 })
    const scroll = vi.fn(({ left }) => { content.scrollLeft = left })
    content.scrollTo = scroll
    const sections = [...content.querySelectorAll('section')]
    sections.forEach((section, index) => { section.getClientRects = () => [{ top: 0, left: (index < 2 ? 0 : 800) - content.scrollLeft }] })
    fireEvent.keyDown(content, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(sections[1])
    expect(scroll).toHaveBeenLastCalledWith({ left: 0, behavior: 'instant' })
    fireEvent.keyDown(sections[1], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(sections[2])
    expect(scroll).toHaveBeenLastCalledWith({ left: 800, behavior: 'instant' })
    fireEvent.keyDown(sections[2], { key: 'PageUp' })
    expect(scroll).toHaveBeenLastCalledWith({ left: 440, behavior: 'instant' })
    expect(navigation.sectionIndex).toBeNull()
  })
  it('reports storage denial rather than claiming preferences survived restart', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Storage denied') })
    render(<Reader />)
    expect(navigation.saveError).toBe(true)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(song).toHaveBeenCalledWith(1)
  })
})
