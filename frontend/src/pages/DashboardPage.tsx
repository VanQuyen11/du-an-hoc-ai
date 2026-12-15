import { Link } from 'react-router'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Layers,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { useAuth } from '@/features/auth/AuthContext'
import { useCoursesWithStructure } from '@/services/courses'
import { useLearningProgress } from '@/services/progress'
import { useReviewQueue } from '@/services/flashcards'
import {
  buildProgressMap,
  computeCourseProgress,
  computeOverallProgress,
} from '@/lib/progress'
import { formatMinutes, getDifficultyLabel } from '@/lib/utils'

function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
      </div>
      <Skeleton className="h-44 rounded-lg" />
    </div>
  )
}

export default function DashboardPage() {
  const { user, profile } = useAuth()
  const coursesQuery = useCoursesWithStructure(Boolean(user))
  const progressQuery = useLearningProgress(user?.id, Boolean(user))
  const reviewQueueQuery = useReviewQueue(100, Boolean(user))

  const greetingName = profile?.display_name?.trim() || user?.email?.split('@')[0] || 'bạn'

  if (coursesQuery.isLoading || progressQuery.isLoading) {
    return <DashboardSkeleton />
  }

  if (coursesQuery.isError || progressQuery.isError) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <ErrorState
          title="Không thể tải dữ liệu tổng quan"
          description="Đã xảy ra lỗi khi đọc danh sách khóa học hoặc tiến độ học tập của bạn."
          onRetry={() => {
            void coursesQuery.refetch()
            void progressQuery.refetch()
          }}
        />
      </div>
    )
  }

  const courses = coursesQuery.data ?? []
  const progressRows = progressQuery.data ?? []
  const dueCardsCount = reviewQueueQuery.data?.length ?? 0
  const progressMap = buildProgressMap(progressRows)
  const summary = computeOverallProgress(courses, progressRows)

  const hasLearningActivity =
    progressRows.length > 0 &&
    (summary.completedLessons > 0 || summary.inProgressLessons > 0)

  const activeCourses = courses
    .map((course) => ({
      course,
      progress: computeCourseProgress(course, progressMap),
    }))
    .filter(
      ({ progress }) =>
        progress.completedLessons > 0 || progress.inProgressLessons > 0,
    )

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6"
    >
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Xin chào, {greetingName}
        </h1>
        <p className="text-sm text-muted-foreground">
          Theo dõi tiến độ thực tế và tiếp tục hành trình học tập của bạn.
        </p>
      </header>

      {!hasLearningActivity ? (
        <div className="space-y-6">
          <EmptyState
            icon={Compass}
            title={
              courses.length > 0
                ? 'Bạn chưa bắt đầu bài học nào'
                : 'Chưa có dữ liệu học tập'
            }
            description={
              courses.length > 0
                ? 'Tiến độ và thống kê học tập sẽ tự động cập nhật khi bạn mở và hoàn thành bài học đầu tiên.'
                : 'Hiện chưa có khóa học nào được xuất bản trong hệ thống. Khi khóa học sẵn sàng, bạn có thể bắt đầu ngay tại đây.'
            }
            action={
              courses.length > 0 ? (
                <Button asChild>
                  <Link to="/courses">
                    <BookOpen className="size-4" aria-hidden="true" />
                    Khám phá thư viện khóa học
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" asChild>
                  <Link to="/courses">Xem thư viện khóa học</Link>
                </Button>
              )
            }
          />

          <section
            aria-label="Flashcard cần ôn"
            className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Flashcard cần ôn hôm nay
              </p>
              {reviewQueueQuery.isLoading ? (
                <Skeleton className="h-7 w-24" />
              ) : reviewQueueQuery.isError ? (
                <p className="text-sm text-destructive">
                  Không thể tải số thẻ cần ôn.
                </p>
              ) : (
                <p className="text-xl font-semibold tracking-tight text-foreground">
                  {dueCardsCount} thẻ đến hạn
                </p>
              )}
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/review">
                <span>Mở ôn tập</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </section>
        </div>
      ) : (
        <>
          <section
            aria-label="Thống kê tiến độ"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Tổng tiến độ</span>
                <span>{summary.percent}%</span>
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {summary.percent}%
              </p>
              <Progress
                value={summary.percent}
                aria-label="Tổng tiến độ học tập"
                className="mt-3 h-2"
              />
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Bài học đã hoàn thành</span>
                <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {summary.completedLessons}
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  / {summary.totalLessons} bài
                </span>
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {summary.inProgressLessons > 0
                  ? `${summary.inProgressLessons} bài đang học dở`
                  : 'Không có bài học dở'}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Khóa học đang tham gia</span>
                <Layers className="size-4 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {summary.startedCourses}
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  / {courses.length} khóa học
                </span>
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Dựa trên lịch sử học của tài khoản này
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Flashcard cần ôn</span>
                <Layers className="size-4 text-primary" aria-hidden="true" />
              </div>
              {reviewQueueQuery.isLoading ? (
                <Skeleton className="mt-2 h-8 w-20" />
              ) : reviewQueueQuery.isError ? (
                <p className="mt-2 text-xs text-destructive">
                  Không thể tải hàng đợi ôn tập.
                </p>
              ) : (
                <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                  {dueCardsCount}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    thẻ đến hạn
                  </span>
                </p>
              )}
              <div className="mt-2">
                <Link
                  to="/review"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <span>Đi tới ôn tập</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          {summary.continueTarget ? (
            <section
              aria-label="Tiếp tục học"
              className="rounded-lg border border-border bg-card p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">Tiếp tục học</Badge>
                    <span>{summary.continueTarget.course.title}</span>
                    <span aria-hidden="true">/</span>
                    <span>{summary.continueTarget.module.title}</span>
                  </div>
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">
                    {summary.continueTarget.lesson.title}
                  </h2>
                  {summary.continueTarget.lesson.summary ? (
                    <p className="max-w-2xl text-sm text-muted-foreground">
                      {summary.continueTarget.lesson.summary}
                    </p>
                  ) : null}
                  {summary.continueTarget.lesson.estimated_minutes ? (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock className="size-3.5" aria-hidden="true" />
                      <span>
                        {formatMinutes(summary.continueTarget.lesson.estimated_minutes)}
                      </span>
                    </p>
                  ) : null}
                </div>

                <Button asChild className="shrink-0">
                  <Link to={summary.continueTarget.path}>
                    <span>Vào bài học</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </section>
          ) : null}

          {activeCourses.length > 0 ? (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-foreground">
                  Khóa học đang học
                </h2>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/courses">Xem tất cả</Link>
                </Button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {activeCourses.map(({ course, progress }) => (
                  <article
                    key={course.id}
                    className="flex flex-col justify-between rounded-lg border border-border bg-card p-5"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline">
                          {getDifficultyLabel(course.level)}
                        </Badge>
                        <span className="text-xs font-medium text-muted-foreground">
                          {progress.completedLessons}/{progress.totalLessons} bài
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-foreground">
                        <Link
                          to={`/courses/${encodeURIComponent(course.slug)}`}
                          className="hover:text-primary"
                        >
                          {course.title}
                        </Link>
                      </h3>
                      {course.description ? (
                        <p className="line-clamp-2 text-sm text-muted-foreground">
                          {course.description}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Tiến độ</span>
                          <span>{progress.percent}%</span>
                        </div>
                        <Progress value={progress.percent} className="h-1.5" />
                      </div>
                      <div className="flex items-center justify-between">
                        <Link
                          to={`/courses/${encodeURIComponent(course.slug)}`}
                          className="text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          Chi tiết khóa học
                        </Link>
                        {progress.nextLesson ? (
                          <Button variant="outline" size="sm" asChild>
                            <Link to={progress.nextLesson.path}>Tiếp tục</Link>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </motion.div>
  )
}
