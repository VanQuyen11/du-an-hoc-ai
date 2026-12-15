import { useMemo } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Flame,
  Info,
  Layers,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { useAuth } from '@/features/auth/AuthContext'
import { useCoursesWithStructure } from '@/services/courses'
import { useUserAnalytics } from '@/services/analytics'
import { buildAnalyticsSummary } from '@/lib/analytics'
import { cn } from '@/lib/utils'

function StatsSkeleton() {
  return (
    <div className="page-content mx-auto w-full max-w-6xl space-y-6 px-4 sm:px-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
      </div>
      <Skeleton className="h-44 rounded-lg" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-lg" />
        <Skeleton className="h-72 rounded-lg" />
      </div>
    </div>
  )
}

const HEATMAP_LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-muted border-border/60',
  1: 'bg-primary/25 border-primary/30',
  2: 'bg-primary/50 border-primary/50',
  3: 'bg-primary/75 border-primary/70',
  4: 'bg-primary border-primary',
}

function formatViDateFromKey(dateKey: string): string {
  const [year, month, day] = dateKey.split('-')
  return `${day}/${month}/${year}`
}

export default function StatsPage() {
  const { user } = useAuth()
  const coursesQuery = useCoursesWithStructure(Boolean(user))
  const analyticsQuery = useUserAnalytics(user?.id, Boolean(user))

  const summary = useMemo(
    () =>
      buildAnalyticsSummary({
        courses: coursesQuery.data ?? [],
        progressRows: analyticsQuery.data?.progressRows ?? [],
        quizAttempts: analyticsQuery.data?.quizAttempts ?? [],
        quizzes: analyticsQuery.data?.quizzes ?? [],
        flashcardReviews: analyticsQuery.data?.flashcardReviews ?? [],
      }),
    [analyticsQuery.data, coursesQuery.data],
  )

  if (coursesQuery.isLoading || analyticsQuery.isLoading) {
    return <StatsSkeleton />
  }

  if (coursesQuery.isError || analyticsQuery.isError) {
    return (
      <div className="page-content mx-auto w-full max-w-6xl px-4 sm:px-6">
        <ErrorState
          title="Không thể tải dữ liệu thống kê"
          description="Đã xảy ra lỗi khi tổng hợp tiến độ, kết quả quiz và lịch sử ôn tập của bạn."
          onRetry={() => {
            void coursesQuery.refetch()
            void analyticsQuery.refetch()
          }}
        />
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="page-content mx-auto w-full max-w-6xl space-y-8 px-4 sm:px-6"
    >
      <header className="page-heading space-y-3">
        <h1 className="font-heading text-3xl font-bold text-primary sm:text-4xl">
          Thống kê học tập
        </h1>
        <p className="text-sm text-muted-foreground">
          Tổng hợp tiến độ hoàn thành bài học, điểm luyện tập và nhịp ôn tập flashcard từ dữ liệu thực tế của bạn.
        </p>
      </header>

      {!summary.hasAnyActivity ? (
        <div className="space-y-4">
          <EmptyState
            icon={BarChart3}
            title="Chưa có dữ liệu hoạt động học tập"
            description="Biểu đồ tiến độ, điểm quiz, chuỗi ngày học và bản đồ nhiệt sẽ xuất hiện sau khi bạn hoàn thành bài học, nộp bài luyện tập hoặc ôn flashcard đầu tiên."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button asChild>
                  <Link to="/courses">
                    <BookOpen className="size-4" aria-hidden="true" />
                    <span>Khám phá khóa học</span>
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/review">Ôn tập flashcard</Link>
                </Button>
              </div>
            }
          />
          <p className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Hệ thống chưa thống kê thời gian học vì chưa có nguồn đo hoạt động thực tế đáng tin cậy nên không hiển thị số ước lượng.
            </span>
          </p>
        </div>
      ) : (
        <>
          <section
            aria-label="Chỉ số học tập chính"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-lg border border-border bg-card shadow-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Chuỗi ngày học liên tiếp</span>
                <Flame className="size-4 text-warning" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {summary.currentStreak}
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  ngày
                </span>
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Tính theo múi giờ hiện tại của thiết bị
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card shadow-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Bài học đã hoàn thành</span>
                <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {summary.completedLessonsCount}
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  bài
                </span>
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Tổng bài đã đánh dấu hoàn thành
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card shadow-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Điểm quiz trung bình</span>
                <Award className="size-4 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {summary.averageQuizScore !== null
                  ? `${summary.averageQuizScore}%`
                  : '—'}
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {summary.quizAttemptCount > 0
                  ? `Qua ${summary.quizAttemptCount} lượt nộp bài`
                  : 'Chưa có lượt làm bài nào'}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card shadow-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Flashcard đến hạn ôn lại</span>
                <Layers className="size-4 text-primary" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {summary.dueFlashcardsCount}
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  thẻ
                </span>
              </p>
              <div className="mt-1.5">
                <Link
                  to="/review"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <span>Ôn tập ngay</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          <section
            aria-label="Bản đồ nhiệt hoạt động 12 tuần"
            className="space-y-4 rounded-lg border border-border bg-card shadow-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-primary">
                  Bản đồ nhiệt hoạt động (12 tuần qua)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Gộp các ngày hoàn thành bài học, nộp quiz và ôn tập flashcard.
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span>Ít</span>
                {([0, 1, 2, 3, 4] as const).map((level) => (
                  <span
                    key={level}
                    className={cn(
                      'inline-block size-3 rounded-[2px] border',
                      HEATMAP_LEVEL_CLASSES[level],
                    )}
                    aria-hidden="true"
                  />
                ))}
                <span>Nhiều</span>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div
                role="grid"
                aria-label="Hoạt động học tập 12 tuần gần nhất"
                className="inline-grid grid-flow-col grid-rows-7 gap-1.5"
              >
                {summary.heatmapWeeks.flatMap((week) =>
                  week.map((cell) => {
                    const label = `${formatViDateFromKey(cell.dateKey)}: ${cell.count} hoạt động`
                    return (
                      <div
                        key={cell.dateKey}
                        role="gridcell"
                        title={label}
                        aria-label={label}
                        className={cn(
                          'size-4 rounded-[3px] border transition-colors',
                          HEATMAP_LEVEL_CLASSES[cell.level],
                        )}
                      />
                    )
                  }),
                )}
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section
              aria-label="Bài học hoàn thành theo ngày"
              className="space-y-3 rounded-lg border border-border bg-card shadow-card p-5"
            >
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-primary">
                  Bài học hoàn thành mỗi ngày (30 ngày qua)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Số bài học đạt trạng thái hoàn thành theo từng ngày.
                </p>
              </div>

              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.lessonsPerDay}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      interval={4}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      width={30}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--card)',
                        borderColor: 'var(--border)',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value} bài`, 'Hoàn thành']}
                    />
                    <Bar
                      dataKey="count"
                      name="Bài hoàn thành"
                      fill="var(--primary)"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section
              aria-label="Xu hướng điểm quiz"
              className="space-y-3 rounded-lg border border-border bg-card shadow-card p-5"
            >
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-primary">
                  Xu hướng điểm quiz
                </h2>
                <p className="text-xs text-muted-foreground">
                  Điểm số (%) qua từng lượt nộp bài luyện tập theo thời gian.
                </p>
              </div>

              {summary.quizScoreTrend.length === 0 ? (
                <div className="flex h-60 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
                  Chưa có lượt nộp bài luyện tập nào.
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={summary.quizScoreTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        width={34}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--card)',
                          borderColor: 'var(--border)',
                          borderRadius: '0.5rem',
                          fontSize: '12px',
                        }}
                        formatter={(value) => [`${value}%`, 'Điểm']}
                      />
                      <Line
                        type="monotone"
                        dataKey="score"
                        name="Điểm quiz"
                        stroke="var(--primary)"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section
              aria-label="Điểm trung bình theo học phần"
              className="space-y-3 rounded-lg border border-border bg-card shadow-card p-5"
            >
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-primary">
                  Điểm trung bình theo học phần
                </h2>
                <p className="text-xs text-muted-foreground">
                  Trung bình điểm quiz (%) của các học phần bạn đã luyện tập.
                </p>
              </div>

              {summary.moduleAverageScores.length === 0 ? (
                <div className="flex h-60 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
                  Chưa có dữ liệu điểm theo học phần.
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.moduleAverageScores}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="moduleTitle"
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        width={34}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--card)',
                          borderColor: 'var(--border)',
                          borderRadius: '0.5rem',
                          fontSize: '12px',
                        }}
                        formatter={(value) => [`${value}%`, 'Điểm trung bình']}
                      />
                      <Bar
                        dataKey="averageScore"
                        name="Điểm trung bình"
                        fill="var(--success)"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section
              aria-label="Flashcard đã ôn theo ngày"
              className="space-y-3 rounded-lg border border-border bg-card shadow-card p-5"
            >
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-primary">
                  Flashcard đã ôn mỗi ngày (30 ngày qua)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Tổng số thẻ đã đánh giá: {summary.flashcardReviewedTotal} thẻ · Đang đến hạn: {summary.dueFlashcardsCount} thẻ.
                </p>
              </div>

              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.flashcardsPerDay}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      interval={4}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                      width={30}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--card)',
                        borderColor: 'var(--border)',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value} thẻ`, 'Đã ôn']}
                    />
                    <Bar
                      dataKey="count"
                      name="Thẻ đã ôn"
                      fill="var(--warning)"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <p className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Lưu ý về thời gian học: Hệ thống hiện chưa thống kê số giờ học vì chưa có nguồn đo thời gian học thực tế đáng tin cậy nên không hiển thị số ước lượng.
            </span>
          </p>
        </>
      )}
    </motion.div>
  )
}
