import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  ListChecks,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Sparkles,
  Timer,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { ThemeToggle } from '@/components/ThemeToggle'
import { useAuth } from '@/features/auth/AuthContext'
import { LessonMarkdown } from '@/features/learning/LessonMarkdown'
import { WorkspaceSidebar } from '@/features/learning/WorkspaceSidebar'
import { WorkspaceRightPanel } from '@/features/ai-tutor/WorkspaceRightPanel'
import { useFocusMode } from '@/features/learning/FocusModeContext'
import { PomodoroTimer } from '@/features/learning/PomodoroTimer'
import { LessonQuiz } from '@/features/quizzes/LessonQuiz'
import { LessonDiscussionsPanel } from '@/features/groups/LessonDiscussionsPanel'
import {
  YouTubePlayer,
  type YouTubePlayerHandle,
} from '@/features/videos/YouTubePlayer'
import { useCourseBySlug } from '@/services/courses'
import { useLessonById, useLessonExtras } from '@/services/lessons'
import { useLearningProgress, useUpsertProgress } from '@/services/progress'
import { useActiveHeading } from '@/hooks/useActiveHeading'
import { extractMarkdownHeadings } from '@/lib/markdown'
import {
  buildProgressMap,
  flattenCourseLessons,
  getLessonStatus,
} from '@/lib/progress'
import { formatMinutes, getDifficultyLabel } from '@/lib/utils'

function WorkspaceSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <Skeleton className="h-4 w-64" />
      <Skeleton className="h-9 w-96 max-w-full" />
      <Skeleton className="aspect-video w-full rounded-lg" />
      <div className="space-y-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    </div>
  )
}

export default function LearningWorkspacePage() {
  const { courseSlug, moduleSlug, lessonSlug } = useParams<{
    courseSlug: string
    moduleSlug: string
    lessonSlug: string
  }>()
  const { user } = useAuth()

  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false)
  const [mobileRightOpen, setMobileRightOpen] = useState(false)
  const {
    focusMode,
    setFocusMode,
    toggleFocusMode,
    pomodoroVisible,
    setPomodoroVisible,
  } = useFocusMode()
  const playerRef = useRef<YouTubePlayerHandle | null>(null)

  const courseQuery = useCourseBySlug(courseSlug, Boolean(user))
  const progressQuery = useLearningProgress(user?.id, Boolean(user))
  const upsertProgress = useUpsertProgress()

  const progressMap = useMemo(
    () => buildProgressMap(progressQuery.data ?? []),
    [progressQuery.data],
  )

  const flatLessons = useMemo(
    () => (courseQuery.data ? flattenCourseLessons(courseQuery.data) : []),
    [courseQuery.data],
  )

  const currentIndex = useMemo(
    () =>
      flatLessons.findIndex(
        (item) =>
          item.module.slug === moduleSlug && item.lesson.slug === lessonSlug,
      ),
    [flatLessons, moduleSlug, lessonSlug],
  )

  const currentItem = currentIndex >= 0 ? flatLessons[currentIndex] : null
  const prevItem = currentIndex > 0 ? flatLessons[currentIndex - 1] : null
  const nextItem =
    currentIndex >= 0 && currentIndex < flatLessons.length - 1
      ? flatLessons[currentIndex + 1]
      : null

  const extrasQuery = useLessonExtras(currentItem?.lesson.id, Boolean(currentItem))
  const lessonQuery = useLessonById(currentItem?.lesson.id, Boolean(user && currentItem))

  const headings = useMemo(
    () => extractMarkdownHeadings(lessonQuery.data?.content_md),
    [lessonQuery.data?.content_md],
  )
  const headingIds = useMemo(() => headings.map((h) => h.id), [headings])
  const activeHeadingId = useActiveHeading(headingIds)

  const sourceDocumentTitles = useMemo(() => {
    const map: Record<string, string> = {}
    for (const source of extrasQuery.data?.sources ?? []) {
      if (source.document) {
        map[source.document.id] = source.document.title
      }
    }
    return map
  }, [extrasQuery.data?.sources])

  const handleGetCurrentVideoSeconds = useCallback(
    () => playerRef.current?.getCurrentTime() ?? 0,
    [],
  )

  const handleSeekVideo = useCallback((seconds: number) => {
    playerRef.current?.seekTo(seconds)
  }, [])

  useEffect(() => {
    if (!focusMode) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFocusMode(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [focusMode, setFocusMode])

  if (courseQuery.isLoading || progressQuery.isLoading || lessonQuery.isLoading) {
    return <WorkspaceSkeleton />
  }

  if (courseQuery.isError || progressQuery.isError || lessonQuery.isError) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        <ErrorState
          title="Không thể tải bài học"
          description="Đã xảy ra lỗi khi đọc dữ liệu bài học hoặc tiến độ của bạn."
          onRetry={() => {
            void courseQuery.refetch()
            void progressQuery.refetch()
            if (currentItem) {
              void lessonQuery.refetch()
            }
          }}
        />
      </div>
    )
  }

  const course = courseQuery.data
  const lesson = lessonQuery.data

  if (!course || !currentItem || !lesson) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        <EmptyState
          icon={BookOpen}
          title="Không tìm thấy bài học"
          description="Bài học bạn yêu cầu không tồn tại trong khóa học này."
          action={
            <Button variant="outline" asChild>
              <Link to={course ? `/courses/${encodeURIComponent(course.slug)}` : '/courses'}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                {course ? 'Quay lại khóa học' : 'Về thư viện khóa học'}
              </Link>
            </Button>
          }
        />
      </div>
    )
  }

  const { module: activeModule } = currentItem
  const lessonStatus = getLessonStatus(progressMap, lesson.id)
  const isCompleted = lessonStatus === 'completed'
  const objectives = (lesson.objectives ?? []).filter((item) => item.trim().length > 0)
  const prerequisites = (lesson.prerequisites ?? []).filter(
    (item) => item.trim().length > 0,
  )
  const keyTakeaways = (lesson.key_takeaways ?? []).filter(
    (item) => item.trim().length > 0,
  )

  const handleToggleCompleted = () => {
    if (!user) {
      return
    }
    const nextStatus = isCompleted ? 'in_progress' : 'completed'
    upsertProgress.mutate(
      {
        userId: user.id,
        lessonId: lesson.id,
        status: nextStatus,
        lastVideoSeconds: progressMap.get(lesson.id)?.last_video_seconds ?? 0,
      },
      {
        onSuccess: () => {
          toast.success(
            nextStatus === 'completed'
              ? 'Đã đánh dấu hoàn thành bài học.'
              : 'Đã chuyển bài học về trạng thái đang học.',
          )
        },
        onError: () => {
          toast.error('Không thể cập nhật tiến độ bài học. Vui lòng thử lại.')
        },
      },
    )
  }

  const handleVideoPlay = () => {
    if (!user || lessonStatus !== 'not_started') {
      return
    }
    upsertProgress.mutate({
      userId: user.id,
      lessonId: lesson.id,
      status: 'in_progress',
      lastVideoSeconds: progressMap.get(lesson.id)?.last_video_seconds ?? 0,
    })
  }

  const handleSaveVideoPosition = (seconds: number) => {
    if (!user) {
      return
    }
    upsertProgress.mutate({
      userId: user.id,
      lessonId: lesson.id,
      status: lessonStatus === 'completed' ? 'completed' : 'in_progress',
      lastVideoSeconds: Math.max(0, Math.floor(seconds)),
    })
  }

  const lessonVideos = extrasQuery.data?.videos ?? []
  const hasVideo = lessonVideos.length > 0
  const savedVideoSeconds = progressMap.get(lesson.id)?.last_video_seconds ?? 0

  return (
    <div
      className={
        focusMode
          ? 'fixed inset-0 z-40 flex flex-col bg-background'
          : 'flex min-h-[calc(100dvh-5rem)] flex-col bg-background'
      }
    >
      <div style={{ top: focusMode ? 0 : '5rem' }} className="sticky z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-1.5">
          {!focusMode ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="hidden lg:inline-flex"
                onClick={() => setLeftOpen((prev) => !prev)}
                aria-label={leftOpen ? 'Thu gọn thanh điều hướng trái' : 'Mở thanh điều hướng trái'}
                aria-pressed={leftOpen}
              >
                <PanelLeft className="size-4" aria-hidden="true" />
              </Button>

              <Sheet open={mobileLeftOpen} onOpenChange={setMobileLeftOpen}>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 px-2 lg:hidden"
                    aria-label="Mở danh sách bài học"
                  >
                    <PanelLeft className="size-4" aria-hidden="true" />
                    <span className="text-xs">Bài học</span>
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[85vw] max-w-xs p-0">
                  <SheetHeader className="sr-only">
                    <SheetTitle>Danh sách bài học</SheetTitle>
                  </SheetHeader>
                  <WorkspaceSidebar
                    course={course}
                    currentLessonId={lesson.id}
                    progressMap={progressMap}
                    onNavigate={() => setMobileLeftOpen(false)}
                  />
                </SheetContent>
              </Sheet>
            </>
          ) : null}

          <span className="truncate text-xs font-medium text-muted-foreground">
            {lesson.title}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {focusMode ? (
            <Button
              type="button"
              variant={pomodoroVisible ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setPomodoroVisible(!pomodoroVisible)}
              aria-pressed={pomodoroVisible}
              className="gap-1.5 px-2.5 text-xs"
            >
              <Timer className="size-3.5" aria-hidden="true" />
              <span>Pomodoro</span>
            </Button>
          ) : null}

          <Button
            type="button"
            variant={focusMode ? 'secondary' : 'ghost'}
            size="sm"
            onClick={toggleFocusMode}
            className="gap-1.5 px-2.5 text-xs"
          >
            {focusMode ? (
              <>
                <Minimize2 className="size-3.5" aria-hidden="true" />
                <span>Thoát tập trung</span>
              </>
            ) : (
              <>
                <Maximize2 className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Chế độ tập trung</span>
              </>
            )}
          </Button>

          {focusMode ? <ThemeToggle /> : null}

          {!focusMode ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="hidden xl:inline-flex"
                onClick={() => setRightOpen((prev) => !prev)}
                aria-label={rightOpen ? 'Thu gọn bảng công cụ phải' : 'Mở bảng công cụ phải'}
                aria-pressed={rightOpen}
              >
                <PanelRight className="size-4" aria-hidden="true" />
              </Button>

              <Sheet open={mobileRightOpen} onOpenChange={setMobileRightOpen}>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 px-2 xl:hidden"
                    aria-label="Mở công cụ học tập"
                  >
                    <PanelRight className="size-4" aria-hidden="true" />
                    <span className="text-xs">Công cụ</span>
                  </Button>
                </SheetTrigger>
                <SheetContent side="right" className="w-[88vw] max-w-sm p-0">
                  <SheetHeader className="sr-only">
                    <SheetTitle>Công cụ học tập</SheetTitle>
                  </SheetHeader>
                  <WorkspaceRightPanel
                    lessonId={lesson.id}
                    lessonTitle={lesson.title}
                    lessonSlug={lesson.slug}
                    userId={user?.id ?? ''}
                    headings={headings}
                    activeHeadingId={activeHeadingId}
                    sources={extrasQuery.data?.sources ?? []}
                    sourcesLoading={extrasQuery.isLoading}
                    sourcesError={extrasQuery.isError}
                    onRetrySources={() => void extrasQuery.refetch()}
                    hasVideo={hasVideo}
                    getCurrentVideoSeconds={handleGetCurrentVideoSeconds}
                    onSeekVideo={(seconds) => {
                      handleSeekVideo(seconds)
                      setMobileRightOpen(false)
                    }}
                    onSelectHeading={() => setMobileRightOpen(false)}
                  />
                </SheetContent>
              </Sheet>
            </>
          ) : null}
        </div>
      </div>

      {focusMode && pomodoroVisible ? (
        <div className="border-b border-border bg-muted/30 px-3 py-2 sm:px-4">
          <div className="mx-auto w-full max-w-3xl">
            <PomodoroTimer />
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 overflow-x-clip">
        {!focusMode && leftOpen ? (
          <aside
            aria-label="Điều hướng khóa học"
            className="workspace-panel hidden w-64 shrink-0 border-r border-border lg:block 2xl:w-72"
          >
            <div className="sticky top-32 h-[calc(100dvh-8rem)]">
              <WorkspaceSidebar
                course={course}
                currentLessonId={lesson.id}
                progressMap={progressMap}
              />
            </div>
          </aside>
        ) : null}

        <article className="workspace-article min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 sm:px-8 sm:py-8">
            <nav
              aria-label="Đường dẫn"
              className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
            >
              <Link to="/courses" className="hover:text-foreground">
                Khóa học
              </Link>
              <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
              <Link
                to={`/courses/${encodeURIComponent(course.slug)}`}
                className="truncate hover:text-foreground"
              >
                {course.title}
              </Link>
              <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{activeModule.title}</span>
            </nav>

            <header className="space-y-4 border-b border-border pb-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {lesson.difficulty ? (
                  <Badge variant="outline">
                    {getDifficultyLabel(lesson.difficulty)}
                  </Badge>
                ) : null}
                {lesson.estimated_minutes ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {formatMinutes(lesson.estimated_minutes)}
                  </span>
                ) : null}
                {isCompleted ? (
                  <Badge variant="secondary" className="gap-1 text-success">
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    Đã hoàn thành
                  </Badge>
                ) : null}
              </div>

              <h1 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
                {lesson.title}
              </h1>

              {lesson.summary ? (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {lesson.summary}
                </p>
              ) : null}
            </header>

            {objectives.length > 0 ? (
              <section
                aria-label="Mục tiêu học tập"
                className="rounded-lg border border-border bg-card shadow-card p-5"
              >
                <h2 className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <ListChecks className="size-4 text-primary" aria-hidden="true" />
                  <span>Mục tiêu học tập</span>
                </h2>
                <ul className="mt-3 space-y-1.5 pl-5 text-sm text-foreground/90 list-disc">
                  {objectives.map((objective, idx) => (
                    <li key={idx}>{objective}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {prerequisites.length > 0 ? (
              <section
                aria-label="Kiến thức tiên quyết"
                className="rounded-lg border border-border bg-muted/40 px-5 py-4"
              >
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Kiến thức tiên quyết
                </h2>
                <ul className="mt-2 space-y-1 pl-5 text-sm text-muted-foreground list-disc">
                  {prerequisites.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {hasVideo ? (
              <YouTubePlayer
                ref={playerRef}
                videos={lessonVideos}
                initialSeconds={savedVideoSeconds}
                onPlay={handleVideoPlay}
                onSavePosition={handleSaveVideoPosition}
              />
            ) : null}

            <section aria-label="Nội dung bài học">
              {lesson.content_md && lesson.content_md.trim().length > 0 ? (
                <LessonMarkdown content={lesson.content_md} />
              ) : (
                <EmptyState
                  compact
                  icon={BookOpen}
                  title="Chưa có nội dung bài học"
                  description="Nội dung chi tiết của bài học này chưa được cập nhật."
                />
              )}
            </section>

            {keyTakeaways.length > 0 ? (
              <section
                aria-label="Điểm chính cần nhớ"
                className="rounded-lg border border-border bg-card shadow-card p-5"
              >
                <h2 className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <Sparkles className="size-4 text-primary" aria-hidden="true" />
                  <span>Điểm chính cần nhớ</span>
                </h2>
                <ul className="mt-3 space-y-2 pl-5 text-sm text-foreground/90 list-disc">
                  {keyTakeaways.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {user ? (
              <LessonQuiz
                lessonId={lesson.id}
                userId={user.id}
                documentTitles={sourceDocumentTitles}
              />
            ) : null}

            <Separator />

            {user ? <LessonDiscussionsPanel key={lesson.id} lessonId={lesson.id} /> : null}

            <footer className="flex flex-col gap-3 pb-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                {prevItem ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link to={prevItem.path}>
                      <ArrowLeft className="size-4" aria-hidden="true" />
                      <span>Bài trước</span>
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    <span>Bài trước</span>
                  </Button>
                )}
              </div>

              <Button
                type="button"
                variant={isCompleted ? 'secondary' : 'default'}
                size="sm"
                onClick={handleToggleCompleted}
                disabled={upsertProgress.isPending}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <span>
                  {upsertProgress.isPending
                    ? 'Đang lưu...'
                    : isCompleted
                      ? 'Đã hoàn thành'
                      : 'Đánh dấu hoàn thành'}
                </span>
              </Button>

              <div className="flex items-center justify-end gap-2">
                {nextItem ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link to={nextItem.path}>
                      <span>Bài tiếp theo</span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    <span>Bài tiếp theo</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </footer>
          </div>
        </article>

        {!focusMode && rightOpen ? (
          <aside
            aria-label="Công cụ học tập"
            className="workspace-panel hidden w-72 shrink-0 border-l border-border xl:block 2xl:w-80"
          >
            <div className="sticky top-32 h-[calc(100dvh-8rem)]">
              <WorkspaceRightPanel
                lessonId={lesson.id}
                lessonTitle={lesson.title}
                lessonSlug={lesson.slug}
                userId={user?.id ?? ''}
                headings={headings}
                activeHeadingId={activeHeadingId}
                sources={extrasQuery.data?.sources ?? []}
                sourcesLoading={extrasQuery.isLoading}
                sourcesError={extrasQuery.isError}
                onRetrySources={() => void extrasQuery.refetch()}
                hasVideo={hasVideo}
                getCurrentVideoSeconds={handleGetCurrentVideoSeconds}
                onSeekVideo={handleSeekVideo}
              />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  )
}
