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
  const [profile, setProfile] = useState<ProfileRow | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured)

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) {
      return
    }
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    setProfile(data ?? null)
  }, [])

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false)
      return
    }

    let isMounted = true

    void supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) {
        return
      }
      setSession(data.session)
      if (data.session?.user) {
        void loadProfile(data.session.user.id).finally(() => {
          if (isMounted) {
            setIsLoading(false)
          }
        })
      } else {
        setProfile(null)
        setIsLoading(false)
      }
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) {
        return
      }
      setSession(nextSession)
      if (nextSession?.user) {
        void loadProfile(nextSession.user.id)
      } else {
        setProfile(null)
      }
    })

    return () => {
      isMounted = false
      listener.subscription.unsubscribe()
    }
  }, [loadProfile])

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
    setProfile(null)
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
