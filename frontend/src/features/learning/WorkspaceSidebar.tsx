import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import {
  CheckCircle2,
  Circle,
  CircleDot,
  Search,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useDebounce } from '@/hooks/useDebounce'
import {
  buildLessonPath,
  computeCourseProgress,
  getLessonStatus,
} from '@/lib/progress'
import { cn } from '@/lib/utils'
import type { CourseWithStructure, LearningProgressRow } from '@/types/database'

interface WorkspaceSidebarProps {
  course: CourseWithStructure
  currentLessonId: string
  progressMap: Map<string, LearningProgressRow>
  onNavigate?: () => void
}

export function WorkspaceSidebar({
  course,
  currentLessonId,
  progressMap,
  onNavigate,
}: WorkspaceSidebarProps) {
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebounce(query.trim().toLowerCase(), 150)

  const courseProgress = useMemo(
    () => computeCourseProgress(course, progressMap),
    [course, progressMap],
  )

  const filteredModules = useMemo(() => {
    if (!debouncedQuery) {
      return course.modules
    }
    return course.modules
      .map((mod) => ({
        ...mod,
        lessons: mod.lessons.filter(
          (lesson) =>
            lesson.title.toLowerCase().includes(debouncedQuery) ||
            mod.title.toLowerCase().includes(debouncedQuery),
        ),
      }))
      .filter((mod) => mod.lessons.length > 0)
  }, [course.modules, debouncedQuery])

  return (
    <div className="flex h-full flex-col bg-card">
      <div className="space-y-3 border-b border-border bg-accent/40 p-4">
        <Link
          to={`/courses/${encodeURIComponent(course.slug)}`}
          onClick={onNavigate}
          className="block font-heading text-base font-semibold leading-snug text-primary hover:text-primary"
        >
          {course.title}
        </Link>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {courseProgress.completedLessons}/{courseProgress.totalLessons} bài hoàn
              thành
            </span>
            <span>{courseProgress.percent}%</span>
          </div>
          <Progress value={courseProgress.percent} className="h-1.5" />
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Tìm bài học..."
            aria-label="Tìm bài học trong khóa"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      <ScrollArea className="flex-1">
        <nav aria-label="Danh sách bài học" className="space-y-4 p-3">
          {filteredModules.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              Không tìm thấy bài học phù hợp.
            </p>
          ) : (
            filteredModules.map((mod, modIndex) => (
              <div key={mod.id} className="space-y-1">
                <p className="px-2 text-xs font-semibold text-muted-foreground">
                  {modIndex + 1}. {mod.title}
                </p>
                <ul className="space-y-0.5">
                  {mod.lessons.map((lesson) => {
                    const status = getLessonStatus(progressMap, lesson.id)
                    const isActive = lesson.id === currentLessonId
                    return (
                      <li key={lesson.id}>
                        <Link
                          to={buildLessonPath(course.slug, mod.slug, lesson.slug)}
                          onClick={onNavigate}
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'flex items-start gap-2 rounded-md px-2 py-1.5 text-xs leading-snug transition-colors',
                            isActive
                              ? 'bg-accent font-medium text-accent-foreground'
                              : 'text-foreground/85 hover:bg-muted',
                          )}
                        >
                          <span className="mt-0.5 shrink-0">
                            {status === 'completed' ? (
                              <CheckCircle2
                                className="size-3.5 text-success"
                                aria-hidden="true"
                              />
                            ) : status === 'in_progress' ? (
                              <CircleDot
                                className="size-3.5 text-primary"
                                aria-hidden="true"
                              />
                            ) : (
                              <Circle
                                className="size-3.5 text-muted-foreground/60"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span className="min-w-0 flex-1 break-words">
                            {lesson.title}
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))
          )}
        </nav>
      </ScrollArea>
    </div>
  )
}
