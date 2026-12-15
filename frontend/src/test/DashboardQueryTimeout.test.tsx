import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { createAppQueryClient } from '@/app/queryClient'
import DashboardPage from '@/pages/DashboardPage'
import { QUERY_TIMEOUT_MS } from '@/services/queryTimeout'

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  requireSupabaseClient: () => ({ from: mocks.from, rpc: mocks.rpc }),
}))

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'lan@example.com' }, profile: null }),
}))

describe('Dashboard query timeout', () => {
  let client: ReturnType<typeof createAppQueryClient>
  let stalled: Set<string>
  let signals: AbortSignal[]
  let finishOldRequests: Array<() => void>

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    client = createAppQueryClient()
    signals = []
    finishOldRequests = []
    stalled = new Set()
    const request = (table: string) => {
      const response = stalled.has(table)
        ? new Promise((resolve) => { finishOldRequests.push(() => resolve({ data: [], error: null })) })
        : Promise.resolve({ data: [], error: null })
      const builder = {
        select: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        abortSignal: vi.fn((signal: AbortSignal) => { signals.push(signal); return builder }),
        then: response.then.bind(response),
      }
      return builder
    }
    mocks.from.mockImplementation(request)
    mocks.rpc.mockImplementation(request)
  })

  afterEach(() => {
    client.clear()
    vi.useRealTimers()
  })

  it.each([
    ['courses'],
    ['learning_progress'],
    ['courses', 'modules', 'lessons', 'learning_progress', 'get_review_queue'],
  ])('shows Thử lại for stalled reads %j and recovers without a reload', async (...tables) => {
    stalled = new Set(tables)
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter><DashboardPage /></MemoryRouter>
      </QueryClientProvider>,
    )
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Xin chào, lan' })).not.toBeInTheDocument()

    await act(async () => { await vi.advanceTimersByTimeAsync(QUERY_TIMEOUT_MS) })
    expect(screen.getByRole('alert')).toHaveTextContent('Không thể tải dữ liệu tổng quan')
    expect(signals.some((signal) => signal.aborted)).toBe(true)
    expect(mocks.from).toHaveBeenCalledTimes(4)

    stalled.clear()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(screen.getByRole('heading', { name: 'Xin chào, lan' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await act(async () => { finishOldRequests.forEach((finish) => finish()) })
    expect(screen.getByRole('heading', { name: 'Xin chào, lan' })).toBeInTheDocument()
  })
})
