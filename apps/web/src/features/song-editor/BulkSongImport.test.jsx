import React from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import BulkSongImport from './BulkSongImport'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), personal: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }))
vi.mock('@lavozmisionera/core', () => ({ fetchPersonalSongs: mocks.personal }))
const song = { title: 'Canto original', artist: 'LVM', default_key: 'G', tags: ['Original'], chordpro_content: '[G]Cantamos todos en comunidad' }
beforeEach(() => {
  localStorage.clear()
  mocks.personal.mockReset().mockResolvedValue([])
  mocks.rpc.mockReset().mockImplementation(async (_name, input) => ({ data: { kind: 'personal', row: { id: input.p_payload.id } }, error: null }))
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (_key, run) => run() } })
})
async function open(songs = [], recovered = false) {
  const view = render(<MemoryRouter><BulkSongImport accountId="musician" songs={songs} catalogReady /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Import multiple songs' }))
  await waitFor(() => expect(screen.getByRole('button', { name: recovered ? 'Retry pending rows' : 'Choose files' })).toBeEnabled())
  return view
}
async function upload(value) {
  const input = document.querySelector('input[type=file]')
  fireEvent.change(input, { target: { files: [{ name: 'songs.json', size: 1000, text: async () => JSON.stringify(value) }] } })
  await screen.findByText('1. Canto original')
}

it('previews errors and duplicates, requires explicit selection and creates only private drafts', async () => {
  await open([{ ...song, id: 'catalog' }])
  await upload([song, { ...song, title: '' }])
  expect(screen.getByRole('checkbox', { name: '1. Canto original' })).not.toBeChecked()
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid row: title')
  expect(mocks.rpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox', { name: '1. Canto original' }))
  fireEvent.click(screen.getByRole('button', { name: 'Create selected drafts' }))
  await screen.findByRole('link', { name: 'Open draft' })
  expect(mocks.rpc).toHaveBeenCalledOnce()
  expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_action: 'create_draft', p_payload: { title: song.title } })
})

it('recovers an unconfirmed batch after remount and retries with the exact operation ID', async () => {
  const view = await open()
  await upload([song])
  mocks.rpc.mockResolvedValueOnce({ error: { message: 'Offline' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create selected drafts' }))
  await screen.findByRole('alert')
  const operation = mocks.rpc.mock.calls[0][1]
  view.unmount()
  await open([], true)
  fireEvent.click(await screen.findByRole('button', { name: 'Retry pending rows' }))
  await screen.findByRole('link', { name: 'Open draft' })
  expect(mocks.rpc.mock.calls[1][1]).toEqual(operation)
})

it('keeps pending tracking unless the person explicitly confirms discarding it', async () => {
  await open()
  await upload([song])
  mocks.rpc.mockResolvedValueOnce({ error: { message: 'Offline' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create selected drafts' }))
  await screen.findByRole('alert')
  const confirm = vi.spyOn(globalThis, 'confirm').mockReturnValue(false)
  fireEvent.click(screen.getByRole('button', { name: 'Discard pending tracking' }))
  expect(screen.getByRole('button', { name: 'Retry pending rows' })).toBeInTheDocument()
  confirm.mockReturnValue(true)
  fireEvent.click(screen.getByRole('button', { name: 'Discard pending tracking' }))
  await screen.findByRole('button', { name: 'Choose files' })
  expect(mocks.rpc).toHaveBeenCalledOnce()
  confirm.mockRestore()
})
