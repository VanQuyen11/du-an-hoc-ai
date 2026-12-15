import { buildLessonPath, buildProgressMap } from '@/lib/progress'
import type {
  CourseWithStructure,
  LearningProgressRow,
  LearningStatus,
  LessonSummary,
  ModuleRow,
} from '@/types/database'

export interface ResolvedPrerequisite {
  slug: string
  lessonId: string | null
  title: string
  path: string | null
  completed: boolean
}

export interface RoadmapLessonNode {
  courseId: string
  courseSlug: string
  courseTitle: string
  moduleId: string
  moduleSlug: string
  moduleTitle: string
  lesson: LessonSummary
  path: string
  status: LearningStatus
  updatedAt: string | null
  prerequisites: ResolvedPrerequisite[]
  prerequisitesMet: boolean
  isRecommendedNext: boolean
}

export interface RoadmapModuleGroup {
  module: ModuleRow
  lessons: RoadmapLessonNode[]
  completedCount: number
  totalCount: number
}

export interface RoadmapCourseGroup {
  course: CourseWithStructure
  modules: RoadmapModuleGroup[]
  completedCount: number
  totalCount: number
}

export interface RoadmapData {
  courses: RoadmapCourseGroup[]
  recommendedLesson: RoadmapLessonNode | null
  totalLessons: number
  completedLessons: number
  inProgressLessons: number
}

interface LessonSlugTarget {
  courseId: string
  lesson: LessonSummary
  path: string
}

export function getLearningStatusLabel(status: LearningStatus): string {
  switch (status) {
    case 'completed':
      return 'Hoàn thành'
    case 'in_progress':
      return 'Đang học'
    case 'not_started':
      return 'Chưa học'
  }
}

export function buildRoadmapData(
  courses: CourseWithStructure[],
  progressRows: LearningProgressRow[],
): RoadmapData {
  const progressMap = buildProgressMap(progressRows)
  const globalSlugMap = new Map<string, LessonSlugTarget>()
  const courseSlugMaps = new Map<string, Map<string, LessonSlugTarget>>()

  for (const course of courses) {
    const localMap = new Map<string, LessonSlugTarget>()
    for (const mod of course.modules) {
      for (const lesson of mod.lessons) {
        const target: LessonSlugTarget = {
          courseId: course.id,
          lesson,
          path: buildLessonPath(course.slug, mod.slug, lesson.slug),
        }
        localMap.set(lesson.slug, target)
        if (!globalSlugMap.has(lesson.slug)) {
          globalSlugMap.set(lesson.slug, target)
        }
      }
    }
    courseSlugMaps.set(course.id, localMap)
  }

  const allNodes: RoadmapLessonNode[] = []
  const courseGroups: RoadmapCourseGroup[] = []
  let completedLessons = 0
  let inProgressLessons = 0

  for (const course of courses) {
    const localSlugMap = courseSlugMaps.get(course.id)
    const moduleGroups: RoadmapModuleGroup[] = []
    let courseCompleted = 0
    let courseTotal = 0

    for (const mod of course.modules) {
      const lessonNodes: RoadmapLessonNode[] = []
      let modCompleted = 0

      for (const lesson of mod.lessons) {
        const progressRow = progressMap.get(lesson.id)
        const status: LearningStatus = progressRow?.status ?? 'not_started'
        if (status === 'completed') {
          modCompleted += 1
          courseCompleted += 1
          completedLessons += 1
        } else if (status === 'in_progress') {
          inProgressLessons += 1
        }
        courseTotal += 1

        const rawPrereqs = (lesson.prerequisites ?? [])
          .map((item) => item.trim())
          .filter((item) => item.length > 0)

        const prerequisites: ResolvedPrerequisite[] = rawPrereqs.map((slug) => {
          const target = localSlugMap?.get(slug) ?? globalSlugMap.get(slug)
          if (!target) {
            return {
              slug,
              lessonId: null,
              title: slug,
              path: null,
              completed: false,
            }
          }
          const prereqStatus = progressMap.get(target.lesson.id)?.status ?? 'not_started'
          return {
            slug,
            lessonId: target.lesson.id,
            title: target.lesson.title,
            path: target.path,
            completed: prereqStatus === 'completed',
          }
        })

        const resolvedPrereqs = prerequisites.filter((p) => p.lessonId !== null)
        const prerequisitesMet = resolvedPrereqs.every((p) => p.completed)

        const node: RoadmapLessonNode = {
          courseId: course.id,
          courseSlug: course.slug,
          courseTitle: course.title,
          moduleId: mod.id,
          moduleSlug: mod.slug,
          moduleTitle: mod.title,
          lesson,
          path: buildLessonPath(course.slug, mod.slug, lesson.slug),
          status,
          updatedAt: progressRow?.updated_at ?? null,
          prerequisites,
          prerequisitesMet,
          isRecommendedNext: false,
        }

        lessonNodes.push(node)
        allNodes.push(node)
      }

      moduleGroups.push({
        module: mod,
        lessons: lessonNodes,
        completedCount: modCompleted,
        totalCount: lessonNodes.length,
      })
    }

    courseGroups.push({
      course,
      modules: moduleGroups,
      completedCount: courseCompleted,
      totalCount: courseTotal,
    })
  }

  const pickLatestInProgress = (list: RoadmapLessonNode[]): RoadmapLessonNode | null => {
    if (list.length === 0) {
      return null
    }
    return [...list].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]
  }

  const eligibleInProgress = allNodes.filter(
    (node) => node.status === 'in_progress' && node.prerequisitesMet,
  )
  const eligibleNotStarted = allNodes.find(
    (node) => node.status === 'not_started' && node.prerequisitesMet,
  )
  const anyInProgress = allNodes.filter((node) => node.status === 'in_progress')
  const firstUncompleted = allNodes.find((node) => node.status !== 'completed') ?? null

  const recommended =
    pickLatestInProgress(eligibleInProgress) ??
    eligibleNotStarted ??
    pickLatestInProgress(anyInProgress) ??
    firstUncompleted

  if (recommended) {
    recommended.isRecommendedNext = true
  }

  return {
    courses: courseGroups,
    recommendedLesson: recommended,
    totalLessons: allNodes.length,
    completedLessons,
    inProgressLessons,
  }
}
