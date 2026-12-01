import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SongPracticeWorkspace from '../SongPracticeWorkspace'
import { InstrumentalLine } from '../../../components/song/SongChartLines'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }))
vi.mock('../../../hooks/useSettings', () => ({ useSettings: () => ({ setChordStyle: () => {} }) }))
vi.mock('../ChordDiagrams', () => ({ default: ({ leftHanded }) => <span data-testid="diagram-orientation">{String(leftHanded)}</span> }))

const original = { chords: ['Cmaj9/E', 'D7sus4', 'Emadd9'] }
const parsed = { meta: {}, blocks: [{ lines: [{ instrumental: original }] }] }
function Reader() {
  return <MemoryRouter><SongPracticeWorkspace songId="test" parsed={parsed} baseKey="C" toKey="C" onKeyChange={() => {}} chordStyle="letters" showChords isNarrow={false}>
    {({ displayOptions, beforeChart }) => <>{beforeChart}<div data-testid="chart"><InstrumentalLine spec={original} steps={0} displayOptions={displayOptions} /></div></>}
  </SongPracticeWorkspace></MemoryRouter>
}

describe('musician reading options', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => { cleanup(); vi.restoreAllMocks() })
  it('restores handedness, disables it for keyboard and retains it when returning to strings', () => {
    const view = render(<Reader />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'leftHanded' }))
    expect(screen.getByTestId('diagram-orientation')).toHaveTextContent('true')
    view.unmount()
    render(<Reader />)
    expect(screen.getByRole('checkbox', { name: 'leftHanded' })).toBeChecked()
    const instrument = screen.getByRole('combobox', { name: 'diagrams' })
    fireEvent.change(instrument, { target: { value: 'keyboard' } })
    expect(screen.getByRole('checkbox', { name: 'leftHanded' })).toBeDisabled()
    fireEvent.change(instrument, { target: { value: 'guitar' } })
    expect(screen.getByRole('checkbox', { name: 'leftHanded' })).toBeEnabled()
    expect(screen.getByRole('checkbox', { name: 'leftHanded' })).toBeChecked()
  })
  it('reports that preferences are temporary when browser storage rejects a write', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Storage denied') })
    render(<Reader />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'simplify' }))
    expect(screen.getByRole('alert')).toHaveTextContent('settingsSaveError')
    expect(screen.getByTestId('chart')).toHaveTextContent('C/E')
  })
  it('persists presentation choices, keeps sus/add opt-in and never edits the arrangement', () => {
    const view = render(<Reader />)
    const chart = () => screen.getByTestId('chart').textContent
    expect(chart()).toContain('Cmaj9/E')
    expect(screen.getByRole('checkbox', { name: 'simplifySus' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'simplify' }))
    expect(chart()).toBe('C/E  //  Dsus4  //  Emadd9')
    fireEvent.click(screen.getByRole('checkbox', { name: 'relativeDegrees' }))
    expect(chart()).toBe('1/3  //  2sus4  //  3madd9')
    fireEvent.click(screen.getByRole('checkbox', { name: 'simplifySus' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'simplifyAdd' }))
    expect(chart()).toBe('1/3  //  2  //  3m')
    view.unmount()
    render(<Reader />)
    expect(chart()).toBe('1/3  //  2  //  3m')
    expect(original.chords).toEqual(['Cmaj9/E', 'D7sus4', 'Emadd9'])
    fireEvent.click(screen.getByRole('button', { name: 'reset' }))
    expect(chart()).toBe('Cmaj9/E  //  D7sus4  //  Emadd9')
  })
})
