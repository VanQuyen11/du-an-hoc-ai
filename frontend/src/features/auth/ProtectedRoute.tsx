import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '@/features/auth/AuthContext'
import { PageSkeleton } from '@/components/feedback/PageSkeleton'
import { ErrorState } from '@/components/feedback/ErrorState'

export function ProtectedRoute() {
  const { user, isLoading, profileError, retryProfile } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <main>
        <PageSkeleton />
      </main>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (profileError) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <ErrorState
          title="Không thể tải hồ sơ"
          description={profileError}
          onRetry={retryProfile}
        />
      </main>
    )
  }

  return <Outlet />
}
