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
import { CourseArtwork } from '@/components/CourseArtwork'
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
      className="page-content mx-auto w-full max-w-6xl space-y-10 px-4 sm:px-6"
    >
      <header className="study-hero dashboard-hero mb-6! grid items-center gap-8 md:mb-0! lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="hero-copy min-w-0 space-y-4">
          <h1 className="line-clamp-2 font-heading text-3xl font-bold break-words text-white sm:text-5xl">
            Xin chào, {greetingName}
          </h1>
          <p className="text-sm leading-7 text-white">
            Theo dõi tiến độ thực tế và tiếp tục hành trình học tập của bạn.
          </p>
        </div>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 440 320" fill="none" className="hidden w-full max-w-md justify-self-center lg:block">
          <ellipse cx="224" cy="294" rx="200" ry="15" fill="#6d55bf" fillOpacity="0.24" />
          <path d="M70 241C20 163 24 71 95 48C163 25 163 118 218 102C295 81 355 117 373 191C391 262 270 297 175 283Z" fill="#e7d9ff" fillOpacity="0.45" />
          <circle cx="345" cy="53" r="16" fill="#ffd1ad" />
          <circle cx="47" cy="104" r="6" fill="#ffffff" fillOpacity="0.7" />
          <path d="M365 237C330 218 326 181 337 162C360 173 374 202 365 237Z" fill="#d5b4ff" />
          <path d="M365 240C390 209 414 202 422 178C390 174 365 197 365 240Z" fill="#f0e9ff" />
          <path d="M367 258V198" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
          <path d="M339 243H393L384 288H349L339 243Z" fill="#ffb181" />
          <path d="M348 254H384" stroke="#ffe1cc" strokeWidth="4" strokeLinecap="round" />
          <rect x="38" y="259" width="137" height="29" rx="7" fill="#ffac7b" />
          <path d="M50 265H169V281H50C46 281 46 265 50 265Z" fill="#fff6ed" />
          <rect x="52" y="232" width="131" height="27" rx="7" fill="#7656c1" />
          <path d="M63 238H178V253H63C59 253 59 238 63 238Z" fill="#ffffff" />
          <path d="M151 238V252L157 248L163 252V238" fill="#ffb181" />
          <rect x="103" y="78" width="233" height="183" rx="14" fill="#7255b6" />
          <rect x="111" y="86" width="217" height="166" rx="8" fill="#ffffff" />
          <rect x="123" y="99" width="193" height="106" rx="6" fill="#f0e9ff" />
          <circle cx="220" cy="151" r="30" fill="#ffffff" />
          <path d="M213 137L234 151L213 165V137Z" fill="#9c6be0" />
          <rect x="130" y="220" width="117" height="7" rx="3.5" fill="#e5d7fa" />
          <rect x="130" y="233" width="78" height="5" rx="2.5" fill="#f0e9ff" />
          <circle cx="295" cy="227" r="11" fill="#ffb181" />
          <path d="M80 261H358L373 277C375 282 370 287 365 287H73C68 287 63 282 66 277L80 261Z" fill="#f5efff" />
          <path d="M186 261H252L247 269H191L186 261Z" fill="#d4bbf4" />
          <path d="M74 287H365" stroke="#c9a7ef" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </header>

      <div className="feature-row -mt-13! mb-14! hidden gap-4 md:grid md:grid-cols-3">
        <div className="feature-card">
          <BookOpen className="feature-icon" aria-hidden="true" />
          <div><h2 className="font-heading text-lg font-semibold text-primary">Lộ trình rõ ràng</h2><p className="mt-1 text-xs text-muted-foreground">Khám phá kiến thức từ nền tảng đến thực hành.</p></div>
        </div>
        <div className="feature-card">
          <Clock className="feature-icon" aria-hidden="true" />
          <div><h2 className="font-heading text-lg font-semibold text-primary">Học theo nhịp của bạn</h2><p className="mt-1 text-xs text-muted-foreground">Tiếp nối hành trình, từng bài học mỗi ngày.</p></div>
        </div>
        <div className="feature-card">
          <Layers className="feature-icon" aria-hidden="true" />
          <div><h2 className="font-heading text-lg font-semibold text-primary">Ghi nhớ bền vững</h2><p className="mt-1 text-xs text-muted-foreground">Củng cố kiến thức với flashcard và luyện tập.</p></div>
        </div>
      </div>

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
            className="flex flex-col gap-3 rounded-lg border border-border bg-card shadow-card p-5 sm:flex-row sm:items-center sm:justify-between"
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
            <div className="rounded-lg border border-border bg-card shadow-card p-5">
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

            <div className="rounded-lg border border-border bg-card shadow-card p-5">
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

            <div className="rounded-lg border border-border bg-card shadow-card p-5">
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

            <div className="rounded-lg border border-border bg-card shadow-card p-5">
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
              className="rounded-lg border border-border bg-card shadow-card p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">Tiếp tục học</Badge>
                    <span>{summary.continueTarget.course.title}</span>
                    <span aria-hidden="true">/</span>
                    <span>{summary.continueTarget.module.title}</span>
                  </div>
                  <h2 className="text-lg font-semibold tracking-tight text-primary">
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
                <h2 className="text-base font-semibold text-primary">
                  Khóa học đang học
                </h2>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/courses">Xem tất cả</Link>
                </Button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {activeCourses.map(({ course, progress }, index) => (
                  <article
                    key={course.id}
                    className="course-card flex flex-col justify-between rounded-lg border border-border bg-card"
                  >
                    <CourseArtwork number={index + 1} />
                    <div className="space-y-2 px-6 pt-6">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline">
                          {getDifficultyLabel(course.level)}
                        </Badge>
                        <span className="text-xs font-medium text-muted-foreground">
                          {progress.completedLessons}/{progress.totalLessons} bài
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-primary">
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

                    <div className="mt-4 space-y-3 px-6 pb-6">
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
