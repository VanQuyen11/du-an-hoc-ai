import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Navigate, Route, Routes } from 'react-router'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { AuthProvider, useAuth } from '@/features/auth/AuthContext'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import type { ProfileRow } from '@/types/database'
import { StrictMode } from 'react'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  from: vi.fn(),
  maybeSingle: vi.fn(),
  unsubscribe: vi.fn(),
  abortSignal: vi.fn(),
  signInWithPassword: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
      signInWithPassword: mocks.signInWithPassword,
    },
    from: mocks.from,
  },
}))

const SESSION = { user: { id: 'user-1', email: 'lan@example.com' } } as Session
const PROFILE: ProfileRow = {
  id: 'user-1',
  display_name: 'Lan',
  role: 'student',
  created_at: '2026-12-01T00:00:00Z',
}

let authCallback: (event: AuthChangeEvent, session: Session | null) => void
let initialSession: Session | null

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise })
  return { promise, resolve }
}

function Dashboard() {
  const { profile } = useAuth()
  return <h1>Tổng quan của {profile?.display_name}</h1>
}

function Login() {
  const { user, signIn } = useAuth()
  return user ? <Navigate to="/" replace /> : (
    <button onClick={() => { void signIn('lan@example.com', 'password') }}>Đăng nhập</button>
  )
}

function renderAuth() {
  return render(
    <AuthProvider>
      <MemoryRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<Dashboard />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
}

async function emit(event: AuthChangeEvent, session: Session | null) {
  await act(async () => {})
  await act(async () => { authCallback(event, session) })
}

async function runDeferredLoad() {
  await act(async () => { await vi.advanceTimersByTimeAsync(0) })
}

describe('AuthProvider và ProtectedRoute', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    initialSession = null
    mocks.getSession.mockResolvedValue({ data: { session: null } })
    mocks.onAuthStateChange.mockImplementation((callback: typeof authCallback) => {
      authCallback = callback
      void Promise.resolve().then(() => callback('INITIAL_SESSION', initialSession))
      return { data: { subscription: { unsubscribe: mocks.unsubscribe } } }
    })
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      abortSignal: mocks.abortSignal.mockReturnThis(),
      maybeSingle: mocks.maybeSingle,
    }
    mocks.from.mockReturnValue(query)
    mocks.maybeSingle.mockResolvedValue({ data: PROFILE, error: null })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('tải hồ sơ sau SIGNED_IN và chỉ truy vấn sau khi callback đã kết thúc', async () => {
    renderAuth()
    await act(async () => {})
    await emit('SIGNED_IN', SESSION)

    expect(mocks.from).not.toHaveBeenCalled()
    expect(screen.getByRole('main')).toContainElement(screen.getByLabelText('Đang tải nội dung'))

    await runDeferredLoad()

    expect(mocks.from).toHaveBeenCalledWith('profiles')
    expect(mocks.from.mock.results[0].value.select).toHaveBeenCalledWith('id, display_name, role, created_at, locked_at')
    expect(screen.getByRole('heading', { name: 'Tổng quan của Lan' })).toBeInTheDocument()
  })

  it('tải hồ sơ từ INITIAL_SESSION mà không đọc lại phiên', async () => {
    initialSession = SESSION
    renderAuth()
    await act(async () => {})
    await runDeferredLoad()
    expect(screen.getByRole('heading', { name: 'Tổng quan của Lan' })).toBeInTheDocument()
    expect(mocks.getSession).not.toHaveBeenCalled()
  })

  it('không chờ getSession đang bị khóa khi SIGNED_IN cung cấp phiên mới', async () => {
    mocks.getSession.mockReturnValue(new Promise(() => {}))
    renderAuth()
    await emit('SIGNED_IN', SESSION)
    await runDeferredLoad()
    expect(screen.getByRole('heading', { name: 'Tổng quan của Lan' })).toBeInTheDocument()
    expect(mocks.getSession).not.toHaveBeenCalled()
  })

  it('giải phóng khóa đăng nhập trước khi đọc hồ sơ', async () => {
    let lock = Promise.resolve()
    let lockHeld = false
    const withLock = <T,>(operation: () => T | Promise<T>) => {
      const result = lock.then(async () => {
        lockHeld = true
        try {
          return await operation()
        } finally {
          lockHeld = false
        }
      })
      lock = result.then(() => {}, () => {})
      return result
    }
    mocks.signInWithPassword.mockImplementation(() => withLock(async () => {
      expect(lockHeld).toBe(true)
      const callbackResult = authCallback('SIGNED_IN', SESSION)
      expect(callbackResult).toBeUndefined()
      await callbackResult
      return { error: null }
    }))
    mocks.maybeSingle.mockImplementation(() => withLock(() => ({ data: PROFILE, error: null })))

    renderAuth()
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
    await act(async () => {})
    expect(lockHeld).toBe(false)
    expect(mocks.from).not.toHaveBeenCalled()
    await runDeferredLoad()

    expect(mocks.signInWithPassword).toHaveBeenCalledOnce()
    expect(screen.getByRole('heading', { name: 'Tổng quan của Lan' })).toBeInTheDocument()
  })

  it('khởi tạo lại subscription trong StrictMode mà không đọc lại phiên', async () => {
    initialSession = SESSION
    render(<StrictMode><AuthProvider><Dashboard /></AuthProvider></StrictMode>)
    await act(async () => {})
    await runDeferredLoad()
    expect(screen.getByRole('heading', { name: 'Tổng quan của Lan' })).toBeInTheDocument()
    expect(mocks.getSession).not.toHaveBeenCalled()
    expect(mocks.unsubscribe).toHaveBeenCalledOnce()
  })

  it.each(['query', 'rejection', 'missing'] as const)(
    'hiển thị lỗi %s và tải lại hồ sơ khi nhấn Thử lại',
    async (failure) => {
      if (failure === 'rejection') {
        mocks.maybeSingle.mockRejectedValueOnce(new Error('Mất kết nối'))
      } else {
        mocks.maybeSingle.mockResolvedValueOnce({
          data: null,
          error: failure === 'query' ? { message: 'Mất kết nối' } : null,
        })
      }
      renderAuth()
      await emit('SIGNED_IN', SESSION)
      await runDeferredLoad()

      expect(screen.getByRole('main')).toContainElement(screen.getByRole('alert'))
      expect(screen.getByRole('alert')).toHaveTextContent('Không thể tải hồ sơ')
      expect(screen.queryByRole('heading', { name: 'Tổng quan của Lan' })).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
      expect(screen.getByLabelText('Đang tải nội dung')).toBeInTheDocument()
      await runDeferredLoad()

      expect(mocks.maybeSingle).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('heading', { name: 'Tổng quan của Lan' })).toBeInTheDocument()
    },
  )

  it('hết thời gian chờ thì báo lỗi, cho thử lại và bỏ qua kết quả cũ', async () => {
    const stalled = deferred<{ data: ProfileRow; error: null }>()
    mocks.maybeSingle.mockReturnValueOnce(stalled.promise)
    renderAuth()
    await emit('SIGNED_IN', SESSION)
    await runDeferredLoad()
    const signal = mocks.abortSignal.mock.calls[0][0] as AbortSignal

    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.getByRole('alert')).toHaveTextContent('Không thể tải hồ sơ')
    expect(signal.aborted).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await runDeferredLoad()
    await act(async () => {
      stalled.resolve({ data: { ...PROFILE, display_name: 'Hồ sơ cũ' }, error: null })
    })
    expect(screen.getByRole('heading', { name: 'Tổng quan của Lan' })).toBeInTheDocument()
  })

  it('không áp dụng hồ sơ của phiên cũ sau khi đổi tài khoản', async () => {
    const previous = deferred<{ data: ProfileRow; error: null }>()
    mocks.maybeSingle.mockReturnValueOnce(previous.promise)
    renderAuth()
    await emit('SIGNED_IN', SESSION)
    await runDeferredLoad()
    mocks.maybeSingle.mockResolvedValueOnce({
      data: { ...PROFILE, id: 'user-2', display_name: 'Minh' }, error: null,
    })
    await emit('SIGNED_IN', { ...SESSION, user: { ...SESSION.user, id: 'user-2' } })
    await runDeferredLoad()
    await act(async () => { previous.resolve({ data: PROFILE, error: null }) })
    expect(screen.getByRole('heading', { name: 'Tổng quan của Minh' })).toBeInTheDocument()
  })

  it('hủy truy vấn đã hẹn khi đăng xuất hoặc unmount', async () => {
    const { unmount } = renderAuth()
    await emit('SIGNED_IN', SESSION)
    await emit('SIGNED_OUT', null)
    await runDeferredLoad()
    expect(mocks.from).not.toHaveBeenCalled()
    expect(screen.getByText('Đăng nhập')).toBeInTheDocument()

    await emit('SIGNED_IN', SESSION)
    unmount()
    await runDeferredLoad()
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.unsubscribe).toHaveBeenCalledOnce()
  })
})
