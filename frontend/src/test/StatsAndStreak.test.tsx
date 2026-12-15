import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { render, screen } from '@testing-library/react'
import { computeCurrentStreak } from '@/lib/analytics'
import StatsPage from '@/pages/StatsPage'
import type { AuthContextValue } from '@/features/auth/AuthContext'

const useCoursesMock = vi.fn()
const useAnalyticsMock = vi.fn()

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: (): AuthContextValue => ({
    session: null,
    user: { id: 'u1', email: 'hocvien@example.com' } as AuthContextValue['user'],
    profile: {
      id: 'u1',
      display_name: 'Học viên',
      role: 'student',
      created_at: '2026-01-01T00:00:00Z',
    },
    isLoading: false,
    signIn: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => ({ error: null })),
  }),
}))

vi.mock('@/services/courses', () => ({
  useCoursesWithStructure: () => useCoursesMock(),
}))

vi.mock('@/services/analytics', () => ({
  useUserAnalytics: () => useAnalyticsMock(),
}))

describe('computeCurrentStreak', () => {
  it('tính đúng chuỗi ngày học qua ranh giới ngày theo múi giờ địa phương', () => {
    const timestamps = [
      '2026-12-14T16:30:00Z',
      '2026-12-14T17:30:00Z',
    ]
    const now = new Date('2026-12-15T03:00:00Z')

    expect(computeCurrentStreak(timestamps, now, 'Asia/Ho_Chi_Minh')).toBe(2)
    expect(computeCurrentStreak(timestamps, now, 'UTC')).toBe(1)
  })

  it('dừng chuỗi khi có ngày bị ngắt quãng và trả về 0 nếu nghỉ quá 1 ngày', () => {
    const now = new Date('2026-12-15T05:00:00Z')

    const withGap = [
      '2026-12-15T02:00:00Z',
      '2026-12-13T02:00:00Z',
      '2026-12-12T02:00:00Z',
    ]
    expect(computeCurrentStreak(withGap, now, 'Asia/Ho_Chi_Minh')).toBe(1)

    const stale = [
      '2026-12-12T02:00:00Z',
      '2026-12-11T02:00:00Z',
    ]
    expect(computeCurrentStreak(stale, now, 'Asia/Ho_Chi_Minh')).toBe(0)
  })
})

describe('StatsPage empty state', () => {
  it('hiển thị empty state và ghi chú chưa thống kê thời gian học khi chưa có hoạt động', () => {
    useCoursesMock.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    useAnalyticsMock.mockReturnValue({
      data: {
        progressRows: [],
        quizAttempts: [],
        quizzes: [],
        flashcardReviews: [],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })

    render(
      <MemoryRouter>
        <StatsPage />
      </MemoryRouter>,
    )

    expect(
      screen.getByText('Chưa có dữ liệu hoạt động học tập'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/chưa thống kê thời gian học/i),
    ).toBeInTheDocument()
  })
})
