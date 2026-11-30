import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import OfflineSetlists from '../OfflineSetlists'

const state = vi.hoisted(() => ({ ownerId: 'musician', setlists: [], error: null }))
const actions = vi.hoisted(() => ({ remove: vi.fn(), notify: vi.fn(), toast: vi.fn() }))
vi.mock('../../../hooks/useOfflineSetlists', () => ({
  useOfflineSetlists: () => state,
  offlineSetlists: { remove: actions.remove },
  notifyOfflineSetlists: actions.notify,
}))
vi.mock('../../../utils/app/toast', () => ({ showToast: actions.toast }))

function fixture() {
  const song = { id: 'one', slug: null, title: 'Original', artist: null, default_key: 'D', tempo: null, time_signature: null, chordpro_content: '[D]Canción original' }
  const item = { entryKey: 'first', songId: song.id, toKey: 'G', notes: null, song, verseLines: null }
  return { id: 'sunday', name: 'Domingo', serviceDate: null, updatedAt: null, savedAt: '2026-11-29T12:00:00Z', items: [item, { ...item, entryKey: 'reprise' }] }
}

beforeEach(() => {
  vi.clearAllMocks()
  state.ownerId = 'musician'
  state.setlists = [fixture()]
  state.error = null
})

describe('downloaded content overview', () => {
  it('shows the saved rehearsal, appearances and storage size and opens its offline reader', () => {
    render(<MemoryRouter><OfflineSetlists /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /Domingo/ })).toHaveAttribute('href', '/worship?offline=sunday')
    expect(screen.getByText(/Song appearances: 2 · Readings: 0 · 1 KiB/)).toBeInTheDocument()
    expect(screen.getByText(/Downloaded setlists: 1 · 1 KiB/)).toBeInTheDocument()
  })
  it('reports a failed removal and does not announce that the stored copy changed', async () => {
    actions.remove.mockRejectedValueOnce(new Error('Storage unavailable'))
    render(<MemoryRouter><OfflineSetlists /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: /Domingo/ }))
    expect(actions.remove).toHaveBeenCalledWith('musician', 'sunday')
    expect(actions.toast).toHaveBeenCalledWith(expect.stringContaining('Could not save'))
    expect(actions.notify).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: /Domingo/ })).toBeInTheDocument()
  })
  it('hides downloads when there is no active offline account', () => {
    state.ownerId = ''
    render(<MemoryRouter><OfflineSetlists /></MemoryRouter>)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
