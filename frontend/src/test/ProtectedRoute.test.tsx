import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import type { AuthContextValue } from '@/features/auth/AuthContext'

const useAuthMock = vi.fn<() => AuthContextValue>()

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => useAuthMock(),
}))

function createAuthState(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    session: null,
    user: null,
    profile: null,
    isLoading: false,
    signIn: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => ({ error: null })),
    ...overrides,
  }
}

describe('ProtectedRoute', () => {
  it('chuyển hướng người dùng chưa đăng nhập sang trang /login', () => {
    useAuthMock.mockReturnValue(createAuthState({ user: null, isLoading: false }))

    render(
      <MemoryRouter initialEntries={['/courses']}>
        <Routes>
          <Route path="/login" element={<div>Trang đăng nhập</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/courses" element={<div>Thư viện khóa học</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Trang đăng nhập')).toBeInTheDocument()
    expect(screen.queryByText('Thư viện khóa học')).not.toBeInTheDocument()
  })

  it('hiển thị nội dung được bảo vệ khi người dùng đã đăng nhập', () => {
    useAuthMock.mockReturnValue(
      createAuthState({
        user: { id: 'user-1', email: 'hocvien@example.com' } as AuthContextValue['user'],
        isLoading: false,
      }),
    )

    render(
      <MemoryRouter initialEntries={['/courses']}>
        <Routes>
          <Route path="/login" element={<div>Trang đăng nhập</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/courses" element={<div>Thư viện khóa học</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Thư viện khóa học')).toBeInTheDocument()
    expect(screen.queryByText('Trang đăng nhập')).not.toBeInTheDocument()
  })

  it('hiển thị trạng thái đang tải khi chưa xác định phiên đăng nhập', () => {
    useAuthMock.mockReturnValue(createAuthState({ user: null, isLoading: true }))

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/login" element={<div>Trang đăng nhập</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<div>Tổng quan</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByLabelText('Đang tải nội dung')).toBeInTheDocument()
    expect(screen.queryByText('Trang đăng nhập')).not.toBeInTheDocument()
  })
})
