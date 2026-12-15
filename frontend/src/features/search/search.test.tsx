import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { ReactNode } from 'react'
import { splitHighlight } from './highlightParts'
import { Highlight } from './Highlight'
import { SearchBox } from './SearchBox'
import { SearchPalette } from './SearchPalette'
import { useSearch } from '@/services/search'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true, requireSupabaseClient: () => ({ rpc }),
}))
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'search-user' } }),
}))

const result = {
  kind: 'lesson', id: 'lesson-1', title: 'Học máy', snippet: 'Giới thiệu Học Máy cơ bản',
  course_slug: 'ai', module_slug: 'co-ban', lesson_slug: 'hoc-may',
}

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
}

beforeEach(() => {
  rpc.mockReset()
  rpc.mockImplementation(() => {
    const value = Promise.resolve({ data: [result], error: null })
    return Object.assign(value, { abortSignal: () => value })
  })
})
afterEach(() => { vi.useRealTimers() })

describe('safe highlight', () => {
  it('splits multiple matches while preserving the surrounding text', () => {
    expect(splitHighlight('a học b máy c', 'hoc may')).toEqual([
      { text: 'a ', highlighted: false }, { text: 'học', highlighted: true },
      { text: ' b ', highlighted: false }, { text: 'máy', highlighted: true }, { text: ' c', highlighted: false },
    ])
  })
  it.each(['hoc may', 'học máy', 'HỌC MÁY'])('preserves Vietnamese casing and accents for query %s', (query) => {
    expect(splitHighlight('Giới thiệu Học Máy cơ bản', query)).toEqual([
      { text: 'Giới thiệu ', highlighted: false }, { text: 'Học Máy', highlighted: true },
      { text: ' cơ bản', highlighted: false },
    ])
  })
  it.each(['đặc trưng', 'dac trung'])('highlights Đặc trưng for query %s', (query) => {
    expect(splitHighlight('Đặc trưng', query)).toEqual([{ text: 'Đặc trưng', highlighted: true }])
  })
  it('maps decomposed Vietnamese accents back to their original characters', () => {
    const text = 'Học Máy'.normalize('NFD')
    expect(splitHighlight('😀 ' + text + '!', 'hoc may')).toEqual([
      { text: '😀 ', highlighted: false }, { text, highlighted: true }, { text: '!', highlighted: false },
    ])
  })
  it('renders HTML and marker-like content literally without injecting highlight markup', () => {
    const text = '<script>alert(1)</script><img src=x onerror=alert(1)>[[hit]]học[[/hit]]!'
    const { container } = render(<Highlight text={text} query="hoc" />)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('mark')).toHaveTextContent('học')
    expect(container.querySelectorAll('mark')).toHaveLength(1)
    expect(container.textContent).toBe(text)
    expect(splitHighlight('[[hit]]plain[[/hit]]', 'absent')).toEqual([{ text: '[[hit]]plain[[/hit]]', highlighted: false }])
    expect(splitHighlight('plain', '')).toEqual([{ text: 'plain', highlighted: false }])
    expect(splitHighlight('', 'hoc')).toEqual([])
  })
  it('treats query metacharacters as literal search terms', () => {
    expect(splitHighlight('Học Máy', '.*(hoc)[may]')).toEqual([{ text: 'Học Máy', highlighted: true }])
  })
})

it('debounces rapid input for 250ms and sends only the latest term', async () => {
  vi.useFakeTimers()
  const { rerender } = renderHook(({ q }) => useSearch(q, []), { initialProps: { q: '' }, wrapper })
  rerender({ q: 'hoc' })
  await act(async () => { vi.advanceTimersByTime(200) })
  expect(rpc).not.toHaveBeenCalled()
  rerender({ q: 'hoc may' })
  await act(async () => { vi.advanceTimersByTime(249) })
  expect(rpc).not.toHaveBeenCalled()
  await act(async () => { vi.advanceTimersByTime(1) })
  expect(rpc).toHaveBeenCalledExactlyOnceWith('search_all', { q: 'hoc may', limit_n: 100 })
})

it('supports keyboard selection and opens a direct lesson route', async () => {
  render(<MemoryRouter initialEntries={['/search']}><QueryClientProvider client={new QueryClient()}>
    <Routes><Route path="/search" element={<SearchBox initialQuery="hoc" />} />
      <Route path="/learn/ai/co-ban/hoc-may" element={<p>Bài học được mở</p>} /></Routes>
  </QueryClientProvider></MemoryRouter>)
  await screen.findByRole('option')
  const input = screen.getByRole('combobox')
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByText('Bài học được mở')).toBeInTheDocument()
})

it('opens the palette using Ctrl+K and Cmd+K', () => {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><SearchPalette /></QueryClientProvider></MemoryRouter>)
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'k', metaKey: true })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('sends selected kind filters to the RPC', async () => {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><SearchBox initialQuery="hoc" /></QueryClientProvider></MemoryRouter>)
  await screen.findByRole('option')
  fireEvent.click(screen.getByRole('button', { name: 'Ghi chú' }))
  expect(rpc).toHaveBeenLastCalledWith('search_all', { q: 'hoc', kinds: ['note'], limit_n: 100 })
})
