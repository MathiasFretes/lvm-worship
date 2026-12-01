import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import ChordDiagrams from '../ChordDiagrams'

afterEach(cleanup)
const props = { symbols: ['F'], instrument: 'guitar', display: value => value, label: key => key }

it('mirrors diagram dots without reversing text or the keyboard', () => {
  const view = render(<ChordDiagrams {...props} />)
  const geometry = () => [...view.container.querySelectorAll('circle')].map(dot => [Number(dot.getAttribute('cx')), dot.getAttribute('cy')])
  const right = geometry()
  const fingers = () => [...view.container.querySelectorAll('.finger-number')].map(text => text.textContent)
  const rightFingers = fingers()
  view.rerender(<ChordDiagrams {...props} leftHanded />)
  expect(geometry()).toEqual(right.map(([x, y]) => [100 - x, y]).reverse())
  expect(fingers()).toEqual(rightFingers.reverse())
  expect(view.container.querySelector('[transform]')).toBeNull()
  view.rerender(<ChordDiagrams {...props} instrument="keyboard" />)
  const keyboard = view.container.querySelector('svg').outerHTML
  view.rerender(<ChordDiagrams {...props} instrument="keyboard" leftHanded />)
  expect(view.container.querySelector('svg').outerHTML).toBe(keyboard)
})

it('shows an unavailable diagram rather than substituting another chord', () => {
  render(<ChordDiagrams {...props} symbols={['Cunknown']} />)
  expect(screen.getByText('noDiagram')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'playChord' })).toBeNull()
})
