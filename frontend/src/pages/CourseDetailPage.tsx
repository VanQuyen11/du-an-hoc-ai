import { useMemo } from 'react'
import { Link, useParams } from 'react-router'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  CircleDot,
  Clock,
  Layers,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { useAuth } from '@/features/auth/AuthContext'
import { useCourseBySlug } from '@/services/courses'
import { useLearningProgress } from '@/services/progress'
import {
  buildLessonPath,
  buildProgressMap,
  computeCourseProgress,
  getLessonStatus,
} from '@/lib/progress'
import { formatMinutes, getDifficultyLabel } from '@/lib/utils'

function CourseDetailSkeleton() {
  return (
    <div className="page-content mx-auto w-full max-w-5xl space-y-6 px-4 sm:px-6">
      <Skeleton className="h-4 w-32" />
      <div className="space-y-3">
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-4 w-full max-w-2xl" />
      </div>
      <Skeleton className="h-24 rounded-lg" />
      <Skeleton className="h-56 rounded-lg" />
    </div>
  )
}

export default function CourseDetailPage() {
  const { courseSlug } = useParams<{ courseSlug: string }>()
  const { user } = useAuth()
  const courseQuery = useCourseBySlug(courseSlug, Boolean(user))
  const progressQuery = useLearningProgress(user?.id, Boolean(user))

  const progressMap = useMemo(
    () => buildProgressMap(progressQuery.data ?? []),
    [progressQuery.data],
  )

  if (courseQuery.isLoading || progressQuery.isLoading) {
    return <CourseDetailSkeleton />
  }

  if (courseQuery.isError || progressQuery.isError) {
    return (
      <div className="page-content mx-auto w-full max-w-5xl px-4 sm:px-6">
        <ErrorState
          title="Không thể tải thông tin khóa học"
          description="Đã xảy ra lỗi khi đọc nội dung khóa học."
          onRetry={() => {
            void courseQuery.refetch()
            void progressQuery.refetch()
          }}
        />
      </div>
    )
  }

  const course = courseQuery.data

  if (!course) {
    return (
      <div className="page-content mx-auto w-full max-w-5xl px-4 sm:px-6">
        <EmptyState
          icon={BookOpen}
          title="Không tìm thấy khóa học"
          description="Khóa học bạn đang tìm không tồn tại hoặc đã bị xóa."
          action={
            <Button variant="outline" asChild>
              <Link to="/courses">
                <ArrowLeft className="size-4" aria-hidden="true" />
                Quay về thư viện khóa học
              </Link>
            </Button>
          }
        />
      </div>
    )
  }

  const progress = computeCourseProgress(course, progressMap)
  const hasStarted =
    progress.completedLessons > 0 || progress.inProgressLessons > 0
  const isFinished =
    progress.totalLessons > 0 && progress.completedLessons === progress.totalLessons

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="page-content mx-auto w-full max-w-5xl space-y-8 px-4 sm:px-6"
    >
      <div className="space-y-4">
        <Link
          to="/courses"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Thư viện khóa học</span>
        </Link>

        <div className="surface-panel border-t-4 border-t-accent-foreground p-6 sm:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline">{getDifficultyLabel(course.level)}</Badge>
                <span className="inline-flex items-center gap-1">
                  <Layers className="size-3.5" aria-hidden="true" />
                  {course.modules.length} học phần
                </span>
                <span aria-hidden="true">·</span>
                <span>{progress.totalLessons} bài học</span>
                {course.estimated_minutes ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5" aria-hidden="true" />
                      {formatMinutes(course.estimated_minutes)}
                    </span>
                  </>
                ) : null}
              </div>

              <h1 className="font-heading text-3xl font-bold text-primary sm:text-4xl">
                {course.title}
              </h1>

              {course.description ? (
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  {course.description}
                </p>
              ) : null}
            </div>

            {progress.nextLesson ? (
              <Button asChild className="shrink-0">
                <Link to={progress.nextLesson.path}>
                  <span>
                    {isFinished
                      ? 'Ôn lại khóa học'
                      : hasStarted
                        ? 'Tiếp tục học'
                        : 'Bắt đầu học'}
                  </span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </div>

          <div className="mt-6 space-y-2 border-t border-border pt-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Tiến độ khóa học ({progress.completedLessons}/{progress.totalLessons} bài
                hoàn thành)
              </span>
              <span className="font-medium text-foreground">{progress.percent}%</span>
            </div>
            <Progress value={progress.percent} className="h-2" />
          </div>
        </div>
      </div>

      <section aria-label="Nội dung chương trình" className="space-y-4">
        <h2 className="text-lg font-semibold text-primary">Nội dung chương trình</h2>

        {course.modules.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="Chưa có học phần nào"
            description="Khóa học này chưa có danh sách học phần và bài học."
          />
        ) : (
          <div className="space-y-4">
            {course.modules.map((mod, moduleIndex) => {
              const completedInModule = mod.lessons.filter(
                (lesson) => getLessonStatus(progressMap, lesson.id) === 'completed',
              ).length

              return (
                <section
                  key={mod.id}
                  className="surface-panel overflow-hidden"
                >
                  <div className="border-b border-border bg-muted/40 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Học phần {moduleIndex + 1}
                      </p>
                      <span className="text-xs text-muted-foreground">
                        {completedInModule}/{mod.lessons.length} bài hoàn thành
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-primary">
                      {mod.title}
                    </h3>
                    {mod.description ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {mod.description}
                      </p>
                    ) : null}
                  </div>

                  {mod.lessons.length === 0 ? (
                    <p className="px-5 py-4 text-sm text-muted-foreground">
                      Chưa có bài học trong học phần này.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {mod.lessons.map((lesson, lessonIndex) => {
                        const status = getLessonStatus(progressMap, lesson.id)
                        const lessonPath = buildLessonPath(
                          course.slug,
                          mod.slug,
                          lesson.slug,
                        )

                        return (
                          <li key={lesson.id}>
                            <Link
                              to={lessonPath}
                              className="flex items-start justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40"
                            >
                              <div className="flex min-w-0 items-start gap-3">
                                <span
                                  className="mt-0.5 shrink-0"
                                  aria-label={
                                    status === 'completed'
                                      ? 'Đã hoàn thành'
                                      : status === 'in_progress'
                                        ? 'Đang học'
                                        : 'Chưa học'
                                  }
                                >
                                  {status === 'completed' ? (
                                    <CheckCircle2
                                      className="size-4 text-success"
                                      aria-hidden="true"
                                    />
                                  ) : status === 'in_progress' ? (
                                    <CircleDot
                                      className="size-4 text-primary"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Circle
                                      className="size-4 text-muted-foreground/60"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-sm font-medium text-foreground">
                                    {moduleIndex + 1}.{lessonIndex + 1} {lesson.title}
                                  </p>
                                  {lesson.summary ? (
                                    <p className="line-clamp-1 text-xs text-muted-foreground">
                                      {lesson.summary}
                                    </p>
                                  ) : null}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                                {lesson.difficulty ? (
                                  <Badge
                                    variant="secondary"
                                    className="hidden sm:inline-flex"
                                  >
                                    {getDifficultyLabel(lesson.difficulty)}
                                  </Badge>
                                ) : null}
                                {lesson.estimated_minutes ? (
                                  <span className="whitespace-nowrap">
                                    {formatMinutes(lesson.estimated_minutes)}
                                  </span>
                                ) : null}
                              </div>
                            </Link>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </section>
    </motion.div>
  )
}
