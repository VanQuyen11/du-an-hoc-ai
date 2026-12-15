import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { ProfileRow } from '@/types/database'

export interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: ProfileRow | null
  isLoading: boolean
  profileError?: string | null
  retryProfile?: () => void
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function mapAuthError(message: string): string {
  const normalized = message.toLowerCase()
  if (
    normalized.includes('invalid login credentials') ||
    normalized.includes('invalid credentials')
  ) {
    return 'Email hoặc mật khẩu không chính xác.'
  }
  if (normalized.includes('email not confirmed')) {
    return 'Tài khoản chưa được xác nhận email.'
  }
  if (normalized.includes('too many requests')) {
    return 'Bạn đã thử quá nhiều lần. Vui lòng đợi một lát rồi thử lại.'
  }
  if (normalized.includes('same password') || normalized.includes('different from the old')) {
    return 'Mật khẩu mới phải khác mật khẩu hiện tại.'
  }
  if (normalized.includes('password should be at least')) {
    return 'Mật khẩu cần có ít nhất 8 ký tự.'
  }
  return 'Đã xảy ra lỗi xác thực. Vui lòng thử lại.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isInitializing, setIsInitializing] = useState<boolean>(isSupabaseConfigured)
  const [profileAttempt, setProfileAttempt] = useState(0)
  const [profileState, setProfileState] = useState<{
    userId: string | null
    attempt: number
    data: ProfileRow | null
    error: string | null
    pending: boolean
  }>({ userId: null, attempt: 0, data: null, error: null, pending: false })
  const userId = session?.user.id ?? null
  const hasCurrentProfile = profileState.userId === userId && profileState.attempt === profileAttempt
  const profile = hasCurrentProfile ? profileState.data : null
  const profileError = hasCurrentProfile ? profileState.error : null
  const isLoading = isInitializing || Boolean(userId && (!hasCurrentProfile || profileState.pending))
  const retryProfile = useCallback(() => setProfileAttempt((attempt) => attempt + 1), [])

  useEffect(() => {
    if (!supabase) {
      setIsInitializing(false)
      return
    }

    let isMounted = true
    let receivedAuthEvent = false

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) {
        return
      }
      receivedAuthEvent = true
      setSession(nextSession)
      setIsInitializing(false)
    })

    void supabase.auth.getSession().then(
      ({ data }) => {
        if (isMounted && !receivedAuthEvent) {
          setSession(data.session)
          setIsInitializing(false)
        }
      },
      () => {
        if (isMounted && !receivedAuthEvent) {
          setIsInitializing(false)
        }
      },
    )

    return () => {
      isMounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client || !userId) {
      setProfileState({ userId: null, attempt: profileAttempt, data: null, error: null, pending: false })
      return
    }

    let active = true
    const controller = new AbortController()
    const pendingState = { userId, attempt: profileAttempt, data: null, error: null, pending: true }
    setProfileState(pendingState)

    const fail = () => {
      if (!active) {
        return
      }
      active = false
      setProfileState({
        ...pendingState,
        pending: false,
        error: 'Không thể tải hồ sơ học viên. Vui lòng thử lại.',
      })
    }

    const timeout = setTimeout(() => {
      fail()
      controller.abort()
    }, 10000)

    const deferred = setTimeout(() => {
      void (async () => {
        try {
          const { data, error } = await client
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .abortSignal(controller.signal)
            .maybeSingle()
          if (error || !data) {
            fail()
          } else if (active) {
            setProfileState({ ...pendingState, data, pending: false })
          }
        } catch {
          fail()
        } finally {
          clearTimeout(timeout)
        }
      })()
    }, 0)

    return () => {
      active = false
      clearTimeout(deferred)
      clearTimeout(timeout)
      controller.abort()
    }
  }, [userId, profileAttempt])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: 'Chưa cấu hình kết nối Supabase.' }
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      return { error: mapAuthError(error.message) }
    }
    return { error: null }
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) {
      return
    }
    await supabase.auth.signOut()
    setSession(null)
  }, [])

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!supabase) {
      return { error: 'Chưa cấu hình kết nối Supabase.' }
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) {
      return { error: mapAuthError(error.message) }
    }
    return { error: null }
  }, [])

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        isLoading,
        profileError,
        retryProfile,
        signIn,
        signOut,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth phải được dùng bên trong AuthProvider.')
  }
  return context
}
