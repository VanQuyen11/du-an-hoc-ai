import type {
  CourseWithStructure,
  LearningProgressRow,
  LearningStatus,
  LessonSummary,
  ModuleRow,
} from '@/types/database'

export interface FlatLessonItem {
  course: CourseWithStructure
  module: ModuleRow
  lesson: LessonSummary
  path: string
}

export interface CourseProgressSummary {
  totalLessons: number
  completedLessons: number
  inProgressLessons: number
  percent: number
  nextLesson: FlatLessonItem | null
}

export interface OverallProgressSummary {
  totalLessons: number
  completedLessons: number
  inProgressLessons: number
  startedCourses: number
  percent: number
  continueTarget: FlatLessonItem | null
  continueUpdatedAt: string | null
}

export function buildLessonPath(
  courseSlug: string,
  moduleSlug: string,
  lessonSlug: string,
): string {
  return `/learn/${encodeURIComponent(courseSlug)}/${encodeURIComponent(moduleSlug)}/${encodeURIComponent(lessonSlug)}`
}

export function flattenCourseLessons(course: CourseWithStructure): FlatLessonItem[] {
  const items: FlatLessonItem[] = []
  for (const mod of course.modules) {
    for (const lesson of mod.lessons) {
      items.push({
        course,
        module: mod,
        lesson,
        path: buildLessonPath(course.slug, mod.slug, lesson.slug),
      })
    }
  }
  return items
}

export function buildProgressMap(
  rows: LearningProgressRow[],
): Map<string, LearningProgressRow> {
  return new Map(rows.map((row) => [row.lesson_id, row]))
}

export function getLessonStatus(
  progressMap: Map<string, LearningProgressRow>,
  lessonId: string,
): LearningStatus {
  return progressMap.get(lessonId)?.status ?? 'not_started'
}

export function computeCourseProgress(
  course: CourseWithStructure,
  progressMap: Map<string, LearningProgressRow>,
): CourseProgressSummary {
  const flatLessons = flattenCourseLessons(course)
  const totalLessons = flatLessons.length
  let completedLessons = 0
  let inProgressLessons = 0

  let latestInProgress: { item: FlatLessonItem; updatedAt: string } | null = null
  let firstUncompleted: FlatLessonItem | null = null

  for (const item of flatLessons) {
    const row = progressMap.get(item.lesson.id)
    const status = row?.status ?? 'not_started'
    if (status === 'completed') {
      completedLessons += 1
    } else {
      if (!firstUncompleted) {
        firstUncompleted = item
      }
      if (status === 'in_progress' && row) {
        inProgressLessons += 1
        if (!latestInProgress || row.updated_at > latestInProgress.updatedAt) {
          latestInProgress = { item, updatedAt: row.updated_at }
        }
      }
    }
  }

  const percent =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0
  const nextLesson = latestInProgress?.item ?? firstUncompleted ?? flatLessons[0] ?? null

  return {
    totalLessons,
    completedLessons,
    inProgressLessons,
    percent,
    nextLesson,
  }
}

export function computeOverallProgress(
  courses: CourseWithStructure[],
  progressRows: LearningProgressRow[],
): OverallProgressSummary {
  const progressMap = buildProgressMap(progressRows)
  const allLessonsById = new Map<string, FlatLessonItem>()
  let totalLessons = 0
  let completedLessons = 0
  let inProgressLessons = 0
  let startedCourses = 0

  for (const course of courses) {
    const flat = flattenCourseLessons(course)
    totalLessons += flat.length
    let courseHasActivity = false
    for (const item of flat) {
      allLessonsById.set(item.lesson.id, item)
      const status = progressMap.get(item.lesson.id)?.status ?? 'not_started'
      if (status === 'completed') {
        completedLessons += 1
        courseHasActivity = true
      } else if (status === 'in_progress') {
        inProgressLessons += 1
        courseHasActivity = true
      }
    }
    if (courseHasActivity) {
      startedCourses += 1
    }
  }

  const sortedProgress = [...progressRows].sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  )

  let continueTarget: FlatLessonItem | null = null
  let continueUpdatedAt: string | null = null

  for (const row of sortedProgress) {
    if (row.status === 'in_progress') {
      const target = allLessonsById.get(row.lesson_id)
      if (target) {
        continueTarget = target
        continueUpdatedAt = row.updated_at
        break
      }
    }
  }

  if (!continueTarget) {
    for (const row of sortedProgress) {
      if (row.status === 'completed') {
        const completedItem = allLessonsById.get(row.lesson_id)
        if (completedItem) {
          const courseFlat = flattenCourseLessons(completedItem.course)
          const idx = courseFlat.findIndex(
            (item) => item.lesson.id === completedItem.lesson.id,
          )
          const nextInCourse =
            courseFlat
              .slice(idx + 1)
              .find((item) => getLessonStatus(progressMap, item.lesson.id) !== 'completed') ??
            courseFlat.find(
              (item) => getLessonStatus(progressMap, item.lesson.id) !== 'completed',
            )
          if (nextInCourse) {
            continueTarget = nextInCourse
            continueUpdatedAt = row.updated_at
            break
          }
        }
      }
    }
  }

  const percent =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0

  return {
    totalLessons,
    completedLessons,
    inProgressLessons,
    startedCourses,
    percent,
    continueTarget,
    continueUpdatedAt,
  }
}
