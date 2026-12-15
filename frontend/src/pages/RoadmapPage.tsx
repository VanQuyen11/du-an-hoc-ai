import { useMemo } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Link2,
  PlayCircle,
  Sparkles,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { useAuth } from '@/features/auth/AuthContext'
import { useCoursesWithStructure } from '@/services/courses'
import { useLearningProgress } from '@/services/progress'
import {
  buildRoadmapData,
  getLearningStatusLabel,
  type RoadmapLessonNode,
} from '@/lib/roadmap'
import { cn, formatMinutes, getDifficultyLabel } from '@/lib/utils'

function RoadmapSkeleton() {
  return (
    <div className="page-content mx-auto w-full max-w-5xl space-y-6 px-4 sm:px-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-28 rounded-lg" />
      <Skeleton className="h-64 rounded-lg" />
    </div>
  )
}

function StatusIcon({ status }: { status: RoadmapLessonNode['status'] }) {
  if (status === 'completed') {
    return <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
  }
  if (status === 'in_progress') {
    return <PlayCircle className="size-4 shrink-0 text-primary" aria-hidden="true" />
  }
  return <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
}

export default function RoadmapPage() {
  const { user } = useAuth()
  const coursesQuery = useCoursesWithStructure(Boolean(user))
  const progressQuery = useLearningProgress(user?.id, Boolean(user))

  const roadmap = useMemo(
    () => buildRoadmapData(coursesQuery.data ?? [], progressQuery.data ?? []),
    [coursesQuery.data, progressQuery.data],
  )

  if (coursesQuery.isLoading || progressQuery.isLoading) {
    return <RoadmapSkeleton />
  }

  if (coursesQuery.isError || progressQuery.isError) {
    return (
      <div className="page-content mx-auto w-full max-w-5xl px-4 sm:px-6">
        <ErrorState
          title="Không thể tải lộ trình học tập"
          description="Đã xảy ra lỗi khi đọc danh sách khóa học hoặc tiến độ của bạn."
          onRetry={() => {
            void coursesQuery.refetch()
            void progressQuery.refetch()
          }}
        />
      </div>
    )
  }

  const overallPercent =
    roadmap.totalLessons > 0
      ? Math.round((roadmap.completedLessons / roadmap.totalLessons) * 100)
      : 0

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="page-content mx-auto w-full max-w-5xl space-y-8 px-4 sm:px-6"
    >
      <header className="page-heading space-y-3">
        <h1 className="font-heading text-3xl font-bold text-primary sm:text-4xl">
          Lộ trình học tập
        </h1>
        <p className="text-sm text-muted-foreground">
          Theo dõi thứ tự các học phần, kiến thức tiên quyết và bài học được gợi ý tiếp theo. Mọi bài học đều mở tự do để bạn chủ động lựa chọn.
        </p>
      </header>

      {roadmap.totalLessons === 0 ? (
        <EmptyState
          icon={Compass}
          title="Chưa có lộ trình học tập"
          description="Hiện chưa có học phần hoặc bài học nào được xuất bản trong hệ thống."
          action={
            <Button variant="outline" asChild>
              <Link to="/courses">
                <BookOpen className="size-4" aria-hidden="true" />
                <span>Xem thư viện khóa học</span>
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <section
            aria-label="Tổng quan lộ trình"
            className="grid gap-4 md:grid-cols-2"
          >
            <div className="space-y-3 rounded-lg border border-border bg-card shadow-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Tiến độ toàn lộ trình</span>
                <span>{overallPercent}%</span>
              </div>
              <Progress
                value={overallPercent}
                aria-label="Tiến độ toàn lộ trình"
                className="h-2"
              />
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span>
                  <strong className="text-foreground">{roadmap.completedLessons}</strong> /{' '}
                  {roadmap.totalLessons} bài hoàn thành
                </span>
                <span>
                  <strong className="text-foreground">{roadmap.inProgressLessons}</strong>{' '}
                  bài đang học
                </span>
              </div>
            </div>

            {roadmap.recommendedLesson ? (
              <div className="flex flex-col justify-between gap-3 rounded-lg border border-primary/40 bg-accent/40 p-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    <span>Bài nên học tiếp</span>
                  </div>
                  <p className="text-base font-semibold text-foreground">
                    {roadmap.recommendedLesson.lesson.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {roadmap.recommendedLesson.courseTitle} ·{' '}
                    {roadmap.recommendedLesson.moduleTitle}
                  </p>
                </div>
                <div>
                  <Button size="sm" asChild>
                    <Link to={roadmap.recommendedLesson.path}>
                      <span>Mở bài học này</span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col justify-center gap-1 rounded-lg border border-success/40 bg-success/10 p-5">
                <p className="text-sm font-semibold text-foreground">
                  Bạn đã hoàn thành toàn bộ lộ trình hiện có
                </p>
                <p className="text-xs text-muted-foreground">
                  Bạn vẫn có thể mở lại bất kỳ bài học nào bên dưới để ôn tập.
                </p>
              </div>
            )}
          </section>

          <div className="space-y-8">
            {roadmap.courses.map((courseGroup) => (
              <section key={courseGroup.course.id} className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
                  <div className="space-y-0.5">
                    <h2 className="text-lg font-semibold text-primary">
                      <Link
                        to={`/courses/${encodeURIComponent(courseGroup.course.slug)}`}
                        className="hover:text-primary"
                      >
                        {courseGroup.course.title}
                      </Link>
                    </h2>
                    {courseGroup.course.description ? (
                      <p className="text-xs text-muted-foreground">
                        {courseGroup.course.description}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-xs font-medium text-muted-foreground">
                    {courseGroup.completedCount}/{courseGroup.totalCount} bài hoàn thành
                  </span>
                </div>

                <div className="space-y-4">
                  {courseGroup.modules.map((modGroup, modIdx) => {
                    const modPercent =
                      modGroup.totalCount > 0
                        ? Math.round((modGroup.completedCount / modGroup.totalCount) * 100)
                        : 0
                    return (
                      <div
                        key={modGroup.module.id}
                        className="rounded-lg border border-border bg-card shadow-card p-5"
                      >
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Học phần {modIdx + 1}
                            </p>
                            <h3 className="text-base font-semibold text-primary">
                              {modGroup.module.title}
                            </h3>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span>
                              {modGroup.completedCount}/{modGroup.totalCount} bài
                            </span>
                            <Badge variant="secondary">{modPercent}%</Badge>
                          </div>
                        </div>

                        <ol className="space-y-3">
                          {modGroup.lessons.map((node) => (
                            <li
                              key={node.lesson.id}
                              className={cn(
                                'rounded-md border p-4 transition-colors',
                                node.isRecommendedNext
                                  ? 'border-primary bg-accent/40'
                                  : 'border-border bg-background hover:bg-muted/30',
                              )}
                            >
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div className="min-w-0 flex-1 space-y-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <StatusIcon status={node.status} />
                                    <Link
                                      to={node.path}
                                      className="text-sm font-semibold text-foreground hover:text-primary"
                                    >
                                      {node.lesson.title}
                                    </Link>
                                    {node.isRecommendedNext ? (
                                      <Badge variant="default" className="gap-1 text-[11px]">
                                        <Sparkles className="size-3" aria-hidden="true" />
                                        <span>Bài nên học tiếp</span>
                                      </Badge>
                                    ) : null}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                    <Badge
                                      variant="secondary"
                                      className={cn(
                                        'text-[11px]',
                                        node.status === 'completed' && 'text-success',
                                        node.status === 'in_progress' && 'text-primary',
                                      )}
                                    >
                                      {getLearningStatusLabel(node.status)}
                                    </Badge>
                                    {node.lesson.difficulty ? (
                                      <Badge variant="outline" className="text-[11px]">
                                        {getDifficultyLabel(node.lesson.difficulty)}
                                      </Badge>
                                    ) : null}
                                    {node.lesson.estimated_minutes ? (
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="size-3.5" aria-hidden="true" />
                                        <span>
                                          {formatMinutes(node.lesson.estimated_minutes)}
                                        </span>
                                      </span>
                                    ) : null}
                                  </div>

                                  {node.prerequisites.length > 0 ? (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                                        <Link2 className="size-3" aria-hidden="true" />
                                        <span>Tiên quyết:</span>
                                      </span>
                                      {node.prerequisites.map((prereq) =>
                                        prereq.path ? (
                                          <Link
                                            key={prereq.slug}
                                            to={prereq.path}
                                            className={cn(
                                              'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-medium transition-colors hover:border-primary hover:text-primary',
                                              prereq.completed
                                                ? 'border-success/40 bg-success/10 text-success'
                                                : 'border-border bg-card text-foreground',
                                            )}
                                          >
                                            {prereq.completed ? (
                                              <CheckCircle2
                                                className="size-3 shrink-0"
                                                aria-hidden="true"
                                              />
                                            ) : null}
                                            <span>{prereq.title}</span>
                                          </Link>
                                        ) : (
                                          <Badge
                                            key={prereq.slug}
                                            variant="outline"
                                            className="text-[11px]"
                                          >
                                            {prereq.title}
                                          </Badge>
                                        ),
                                      )}
                                    </div>
                                  ) : null}
                                </div>

                                <div className="shrink-0">
                                  <Button
                                    variant={node.isRecommendedNext ? 'default' : 'outline'}
                                    size="xs"
                                    asChild
                                  >
                                    <Link to={node.path}>
                                      <span>
                                        {node.status === 'completed'
                                          ? 'Xem lại'
                                          : node.status === 'in_progress'
                                            ? 'Tiếp tục'
                                            : 'Bắt đầu'}
                                      </span>
                                      <ArrowRight className="size-3" aria-hidden="true" />
                                    </Link>
                                  </Button>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </motion.div>
  )
}
