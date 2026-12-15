import { Outlet } from 'react-router'
import { useAuth } from '@/features/auth/AuthContext'
import { PageSkeleton } from '@/components/feedback/PageSkeleton'
import NotFoundPage from '@/pages/NotFoundPage'

export function AdminRoute() {
  const { profile, isLoading } = useAuth()
  if (isLoading) return <PageSkeleton />
  return profile?.role === 'admin' && !profile.locked_at ? <Outlet /> : <NotFoundPage />
}
