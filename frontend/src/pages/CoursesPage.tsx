import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import {
  BookOpen,
  Clock,
  LayoutGrid,
  List,
  Search,
  SearchX,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { CourseArtwork } from '@/components/CourseArtwork'
import { ErrorState } from '@/components/feedback/ErrorState'
import { useAuth } from '@/features/auth/AuthContext'
import { useDebounce } from '@/hooks/useDebounce'
import { useCoursesWithStructure } from '@/services/courses'
import { useLearningProgress } from '@/services/progress'
import { buildProgressMap, computeCourseProgress } from '@/lib/progress'
import { cn, formatMinutes, getDifficultyLabel } from '@/lib/utils'
import type { DifficultyLevel } from '@/types/database'

type LevelFilter = 'all' | DifficultyLevel
type ViewMode = 'grid' | 'list'

const LEVEL_FILTERS: { value: LevelFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'beginner', label: 'Cơ bản' },
  { value: 'intermediate', label: 'Trung cấp' },
  { value: 'advanced', label: 'Nâng cao' },
]

function CoursesSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="flex flex-wrap gap-3">
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-9 w-48" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-56 rounded-lg" />
        <Skeleton className="h-56 rounded-lg" />
        <Skeleton className="h-56 rounded-lg" />
      </div>
    </div>
  )
}

export default function CoursesPage() {
  const { user } = useAuth()
  const [searchQuery, setSearchQuery] = useState('')
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const debouncedSearch = useDebounce(searchQuery.trim().toLowerCase(), 200)

  const coursesQuery = useCoursesWithStructure(Boolean(user))
  const progressQuery = useLearningProgress(user?.id, Boolean(user))

  const progressMap = useMemo(
    () => buildProgressMap(progressQuery.data ?? []),
    [progressQuery.data],
  )

  const filteredCourses = useMemo(() => {
    const list = coursesQuery.data ?? []
    return list.filter((course) => {
      if (levelFilter !== 'all' && course.level !== levelFilter) {
        return false
      }
      if (!debouncedSearch) {
        return true
      }
      const haystack = [
        course.title,
        course.description ?? '',
        ...course.modules.map((m) => m.title),
        ...course.modules.flatMap((m) => m.lessons.map((l) => l.title)),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(debouncedSearch)
    })
  }, [coursesQuery.data, levelFilter, debouncedSearch])

  if (coursesQuery.isLoading || progressQuery.isLoading) {
    return <CoursesSkeleton />
  }

  if (coursesQuery.isError || progressQuery.isError) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <ErrorState
          title="Không thể tải thư viện khóa học"
          description="Đã xảy ra lỗi khi đọc danh sách khóa học từ Supabase."
          onRetry={() => {
            void coursesQuery.refetch()
            void progressQuery.refetch()
          }}
        />
      </div>
    )
  }

  const allCourses = coursesQuery.data ?? []

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="page-content mx-auto w-full max-w-6xl space-y-10 px-4 sm:px-6"
    >
      <header className="study-hero">
        <div className="hero-copy space-y-4">
          <h1 className="font-heading text-3xl font-bold text-white sm:text-5xl">
            Thư viện khóa học
          </h1>
          <p className="text-sm leading-7 text-white">
            {allCourses.length > 0
              ? `${allCourses.length} khóa học hiện có trong hệ thống.`
              : 'Danh sách khóa học được xây dựng trực tiếp từ tài liệu học tập.'}
          </p>
        </div>
      </header>

      {allCourses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Chưa có khóa học nào"
          description="Nội dung khóa học chưa được tải lên hệ thống. Sau khi đồng bộ dữ liệu vào Supabase, các khóa học sẽ hiển thị tại đây."
        />
      ) : (
        <>
          <h2 className="text-center font-heading text-3xl font-bold text-primary">Khóa học nổi bật</h2>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Tìm khóa học, học phần hoặc bài học..."
                aria-label="Tìm kiếm khóa học"
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
              <div
                role="group"
                aria-label="Lọc theo độ khó"
                className="flex flex-wrap items-center gap-1"
              >
                {LEVEL_FILTERS.map((item) => (
                  <Button
                    key={item.value}
                    type="button"
                    size="sm"
                    variant={levelFilter === item.value ? 'secondary' : 'ghost'}
                    onClick={() => setLevelFilter(item.value)}
                    aria-pressed={levelFilter === item.value}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>

              <div
                role="group"
                aria-label="Chế độ hiển thị"
                className="flex items-center rounded-md border border-border p-0.5"
              >
                <Button
                  type="button"
                  size="icon-xs"
                  variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                  onClick={() => setViewMode('grid')}
                  aria-label="Hiển thị dạng lưới"
                  aria-pressed={viewMode === 'grid'}
                >
                  <LayoutGrid className="size-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon-xs"
                  variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                  onClick={() => setViewMode('list')}
                  aria-label="Hiển thị dạng danh sách"
                  aria-pressed={viewMode === 'list'}
                >
                  <List className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>

          {filteredCourses.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Không tìm thấy khóa học phù hợp"
              description="Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc độ khó."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('')
                    setLevelFilter('all')
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              }
            />
          ) : (
            <div
              className={cn(
                viewMode === 'grid'
                  ? 'grid gap-7 sm:grid-cols-2 lg:grid-cols-3'
                  : 'flex flex-col gap-6',
              )}
            >
              {filteredCourses.map((course, index) => {
                const progress = computeCourseProgress(course, progressMap)
                const hasStarted =
                  progress.completedLessons > 0 || progress.inProgressLessons > 0

                return (
                  <article
                    key={course.id}
                    className={cn(
                      'course-card rounded-lg border border-border bg-card',
                      viewMode === 'grid'
                        ? 'flex flex-col justify-between'
                        : 'flex flex-col gap-4 lg:flex-row lg:items-stretch lg:justify-between',
                    )}
                  >
                    <CourseArtwork number={index + 1} compact={viewMode === 'list'} />
                    <div className="min-w-0 flex-1 space-y-3 px-6 pt-6 pb-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline">
                          {getDifficultyLabel(course.level)}
                        </Badge>
                        <span>{course.modules.length} học phần</span>
                        <span aria-hidden="true">·</span>
                        <span>{progress.totalLessons} bài học</span>
                        {course.estimated_minutes ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="size-3" aria-hidden="true" />
                              {formatMinutes(course.estimated_minutes)}
                            </span>
                          </>
                        ) : null}
                      </div>

                      <h2 className="font-heading text-xl font-semibold leading-snug text-primary">
                        <Link
                          to={`/courses/${encodeURIComponent(course.slug)}`}
                          className="hover:text-primary"
                        >
                          {course.title}
                        </Link>
                      </h2>

                      {course.description ? (
                        <p className="line-clamp-2 text-sm text-muted-foreground">
                          {course.description}
                        </p>
                      ) : null}
                    </div>

                    <div
                      className={cn(
                        'space-y-4 px-6 pb-6',
                        viewMode === 'grid' ? 'mt-5' : 'w-full pt-6 lg:w-64 shrink-0',
                      )}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>
                            {progress.completedLessons}/{progress.totalLessons} hoàn thành
                          </span>
                          <span>{progress.percent}%</span>
                        </div>
                        <Progress
                          value={progress.percent}
                          aria-label={`Tiến độ ${course.title}`}
                          className="h-1.5"
                        />
                      </div>

                      <div className="flex flex-col gap-2">
                        <Button variant="outline" asChild className="w-full">
                          <Link to={`/courses/${encodeURIComponent(course.slug)}`}>
                            Chi tiết
                          </Link>
                        </Button>
                        {progress.nextLesson ? (
                          <Button size="sm" asChild className="w-full">
                            <Link to={progress.nextLesson.path}>
                              {hasStarted ? 'Tiếp tục' : 'Bắt đầu'}
                            </Link>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}
    </motion.div>
  )
}
