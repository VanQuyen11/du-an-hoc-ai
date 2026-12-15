import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import RegisterPage from '@/pages/RegisterPage'
import { ThemeProvider } from '@/hooks/useTheme'
import {
  InviteRegistrationError,
  mapInviteErrorToMessage,
  submitInviteRegistration,
} from '@/services/invite'
import type { AuthContextValue } from '@/features/auth/AuthContext'

const signInMock = vi.fn<(email: string, password: string) => Promise<{ error: string | null }>>()
const submitInviteMock = vi.fn()

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: (): AuthContextValue => ({
    session: null,
    user: null,
    profile: null,
    isLoading: false,
    signIn: signInMock,
    signOut: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => ({ error: null })),
  }),
}))

vi.mock('@/services/invite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/invite')>()
  return {
    ...actual,
    submitInviteRegistration: (...args: Parameters<typeof actual.submitInviteRegistration>) =>
      submitInviteMock(...args),
  }
})

function renderRegisterPage() {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/" element={<div>Trang tổng quan</div>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  )
}

describe('Invite registration error mapping and form', () => {
  beforeEach(() => {
    signInMock.mockReset()
    submitInviteMock.mockReset()
  })

  it('ánh xạ chính xác các mã lỗi hợp đồng sang thông báo tiếng Việt', () => {
    expect(mapInviteErrorToMessage('invalid_request', 400)).toContain('chưa hợp lệ')
    expect(mapInviteErrorToMessage('invalid_or_expired_code', 403)).toContain('Mã mời')
    expect(mapInviteErrorToMessage('email_taken', 409)).toContain('Email này đã được đăng ký')
    expect(mapInviteErrorToMessage('server_error', 500)).toContain('sự cố')
  })

  it('kiểm tra hợp lệ các trường bắt buộc trước khi gửi yêu cầu', async () => {
    const user = userEvent.setup()
    renderRegisterPage()

    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    expect(await screen.findByText('Mã mời cần có ít nhất 4 ký tự.')).toBeInTheDocument()
    expect(screen.getByText('Tên hiển thị cần có ít nhất 2 ký tự.')).toBeInTheDocument()
    expect(screen.getByText('Vui lòng nhập email.')).toBeInTheDocument()
    expect(screen.getByText('Mật khẩu cần có ít nhất 8 ký tự.')).toBeInTheDocument()
    expect(submitInviteMock).not.toHaveBeenCalled()
  })

  it('hiển thị thông báo lỗi tiếng Việt khi Edge Function trả về mã mời không hợp lệ', async () => {
    const user = userEvent.setup()
    submitInviteMock.mockRejectedValueOnce(
      new InviteRegistrationError('invalid_or_expired_code', 403),
    )

    renderRegisterPage()

    await user.type(screen.getByLabelText('Mã mời'), 'INVITE-403')
    await user.type(screen.getByLabelText('Tên hiển thị'), 'Minh Anh')
    await user.type(screen.getByLabelText('Email'), 'minhanh@example.com')
    await user.type(screen.getByLabelText('Mật khẩu'), 'MatKhauAnToan123')
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Mã mời không hợp lệ, đã hết hạn hoặc đã được sử dụng.')
    expect(signInMock).not.toHaveBeenCalled()
  })

  it('hiển thị thông báo lỗi tiếng Việt khi email đã tồn tại (409)', async () => {
    const user = userEvent.setup()
    submitInviteMock.mockRejectedValueOnce(new InviteRegistrationError('email_taken', 409))

    renderRegisterPage()

    await user.type(screen.getByLabelText('Mã mời'), 'INVITE-409')
    await user.type(screen.getByLabelText('Tên hiển thị'), 'Minh Anh')
    await user.type(screen.getByLabelText('Email'), 'taken@example.com')
    await user.type(screen.getByLabelText('Mật khẩu'), 'MatKhauAnToan123')
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Email này đã được đăng ký.')
  })

  it('gửi payload đúng hợp đồng rồi tự động đăng nhập khi thành công', async () => {
    const user = userEvent.setup()
    submitInviteMock.mockResolvedValueOnce(undefined)
    signInMock.mockResolvedValueOnce({ error: null })

    renderRegisterPage()

    await user.type(screen.getByLabelText('Mã mời'), 'INVITE-200')
    await user.type(screen.getByLabelText('Tên hiển thị'), 'Minh Anh')
    await user.type(screen.getByLabelText('Email'), 'new@example.com')
    await user.type(screen.getByLabelText('Mật khẩu'), 'MatKhauAnToan123')
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    await waitFor(() => {
      expect(submitInviteMock).toHaveBeenCalledWith({
        code: 'INVITE-200',
        display_name: 'Minh Anh',
        email: 'new@example.com',
        password: 'MatKhauAnToan123',
      })
    })
    expect(signInMock).toHaveBeenCalledWith('new@example.com', 'MatKhauAnToan123')
    expect(await screen.findByText('Trang tổng quan')).toBeInTheDocument()
  })

  it('gọi đúng endpoint invite-user và xử lý lỗi từ phản hồi HTTP', async () => {
    const actualInvite = await vi.importActual<typeof import('@/services/invite')>(
      '@/services/invite',
    )
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'email_taken' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await expect(
      actualInvite.submitInviteRegistration(
        {
          code: 'CODE123',
          email: 'a@b.com',
          password: 'password123',
          display_name: 'Tester',
        },
        {
          url: 'https://demo.supabase.co/',
          anonKey: 'anon-key',
          missingVars: [],
          isConfigured: true,
        },
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toThrow('Email này đã được đăng ký')

    expect(fetchMock).toHaveBeenCalledWith(
      'https://demo.supabase.co/functions/v1/invite-user',
      expect.objectContaining({
        method: 'POST',
      }),
    )
    expect(submitInviteRegistration).toBeDefined()
  })
})
