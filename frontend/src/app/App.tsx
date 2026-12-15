import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { isSupabaseConfigured } from '@/lib/supabase'
import { ThemeProvider } from '@/hooks/useTheme'
import { AuthProvider } from '@/features/auth/AuthContext'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { AdminRoute } from '@/features/admin/AdminRoute'
import { AppShell } from '@/layouts/AppShell'
import { ConfigNotice } from '@/components/feedback/ConfigNotice'
import { PageSkeleton } from '@/components/feedback/PageSkeleton'
import { RouteErrorBoundary } from '@/components/feedback/RouteErrorBoundary'
import { Toaster } from '@/components/Toaster'

const LoginPage = lazy(() => import('@/pages/LoginPage'))
const RegisterPage = lazy(() => import('@/pages/RegisterPage'))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const CoursesPage = lazy(() => import('@/pages/CoursesPage'))
const CourseDetailPage = lazy(() => import('@/pages/CourseDetailPage'))
const LearningWorkspacePage = lazy(() => import('@/pages/LearningWorkspacePage'))
const RoadmapPage = lazy(() => import('@/pages/RoadmapPage'))
const ReviewPage = lazy(() => import('@/pages/ReviewPage'))
const StatsPage = lazy(() => import('@/pages/StatsPage'))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))
const SearchPage = lazy(() => import('@/pages/SearchPage'))
const AdminPage = lazy(() => import('@/features/admin/AdminPanel'))
const GroupsPage = lazy(() => import('@/pages/GroupsPage'))
const GroupDetailPage = lazy(() => import('@/pages/GroupDetailPage'))

function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  })
}

const defaultQueryClient = createAppQueryClient()

function LazyRoute({ children }: { children: ReactNode }) {
  return (
    <RouteErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </RouteErrorBoundary>
  )
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <LazyRoute>
            <LoginPage />
          </LazyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <LazyRoute>
            <RegisterPage />
          </LazyRoute>
        }
      />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/search" element={<LazyRoute><SearchPage /></LazyRoute>} />
          <Route path="/groups" element={<LazyRoute><GroupsPage /></LazyRoute>} />
          <Route path="/groups/:groupId" element={<LazyRoute><GroupDetailPage /></LazyRoute>} />
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<LazyRoute><AdminPage /></LazyRoute>} />
          </Route>
          <Route
            path="/"
            element={
              <LazyRoute>
                <DashboardPage />
              </LazyRoute>
            }
          />
          <Route
            path="/courses"
            element={
              <LazyRoute>
                <CoursesPage />
              </LazyRoute>
            }
          />
          <Route
            path="/courses/:courseSlug"
            element={
              <LazyRoute>
                <CourseDetailPage />
              </LazyRoute>
            }
          />
          <Route
            path="/learn/:courseSlug/:moduleSlug/:lessonSlug"
            element={
              <LazyRoute>
                <LearningWorkspacePage />
              </LazyRoute>
            }
          />
          <Route
            path="/roadmap"
            element={
              <LazyRoute>
                <RoadmapPage />
              </LazyRoute>
            }
          />
          <Route
            path="/review"
            element={
              <LazyRoute>
                <ReviewPage />
              </LazyRoute>
            }
          />
          <Route
            path="/stats"
            element={
              <LazyRoute>
                <StatsPage />
              </LazyRoute>
            }
          />
        </Route>
      </Route>
      <Route
        path="*"
        element={
          <LazyRoute>
            <NotFoundPage />
          </LazyRoute>
        }
      />
    </Routes>
  )
}

interface AppProps {
  supabaseConfigured?: boolean
  missingEnvVars?: string[]
  queryClient?: QueryClient
}

export function App({
  supabaseConfigured = isSupabaseConfigured,
  missingEnvVars,
  queryClient = defaultQueryClient,
}: AppProps) {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          {!supabaseConfigured ? (
            <ConfigNotice missingVars={missingEnvVars} />
          ) : (
            <AuthProvider>
              <BrowserRouter>
                <RouteErrorBoundary>
                  <AppRoutes />
                </RouteErrorBoundary>
              </BrowserRouter>
            </AuthProvider>
          )}
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>
    </MotionConfig>
  )
}

export default App
