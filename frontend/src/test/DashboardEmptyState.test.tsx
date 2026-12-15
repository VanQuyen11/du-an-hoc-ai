import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import DashboardPage from '@/pages/DashboardPage'
import type { AuthContextValue } from '@/features/auth/AuthContext'

const useCoursesMock = vi.fn()
const useProgressMock = vi.fn()

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: (): AuthContextValue => ({
    session: null,
    user: { id: 'user-1', email: 'lan@example.com' } as AuthContextValue['user'],
    profile: {
      id: 'user-1',
      display_name: 'Lan Nguyễn',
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

vi.mock('@/services/progress', () => ({
  useLearningProgress: () => useProgressMock(),
}))

describe('DashboardPage empty state', () => {
  it('hiển thị empty state khi chưa có dữ liệu khóa học và tiến độ', () => {
    useCoursesMock.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    useProgressMock.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Xin chào, Lan Nguyễn')).toBeInTheDocument()
    expect(screen.getByText('Chưa có dữ liệu học tập')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Xem thư viện khóa học' }),
    ).toHaveAttribute('href', '/courses')
  })

  it('hiển thị empty state mời bắt đầu học khi có khóa học nhưng chưa có tiến độ', () => {
    useCoursesMock.mockReturnValue({
      data: [
        {
          id: 'c1',
          slug: 'nhap-mon',
          title: 'Nhập môn',
          description: null,
          level: 'beginner',
          estimated_minutes: 30,
          position: 1,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          modules: [],
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    useProgressMock.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Bạn chưa bắt đầu bài học nào')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Khám phá thư viện khóa học' }),
    ).toHaveAttribute('href', '/courses')
  })
})
