import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AdminRoute } from './AdminRoute'

const { state } = vi.hoisted(() => ({ state: { isLoading: false, profile: null as null | { role: string; locked_at: string | null } } }))
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => state }))

function renderGuard() {
  render(<MemoryRouter initialEntries={['/admin']}><Routes><Route element={<AdminRoute />}>
    <Route path="/admin" element={<p>Nội dung quản trị</p>} />
  </Route></Routes></MemoryRouter>)
}

describe('admin guard', () => {
  it.each([null, { role: 'student', locked_at: null }, { role: 'admin', locked_at: '2026-12-15' }])('denies unauthorized profiles: %s', (profile) => {
    state.profile = profile
    state.isLoading = false
    renderGuard()
    expect(screen.getByText('Không tìm thấy trang')).toBeInTheDocument()
    expect(screen.queryByText('Nội dung quản trị')).not.toBeInTheDocument()
  })
  it('allows active admins', () => {
    state.profile = { role: 'admin', locked_at: null }
    state.isLoading = false
    renderGuard()
    expect(screen.getByText('Nội dung quản trị')).toBeInTheDocument()
  })
  it('waits for authentication loading', () => {
    state.isLoading = true
    renderGuard()
    expect(screen.getByLabelText('Đang tải nội dung')).toBeInTheDocument()
    expect(screen.queryByText('Nội dung quản trị')).not.toBeInTheDocument()
  })
})
