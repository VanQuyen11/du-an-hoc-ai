import { useQuery } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import { withQueryTimeout } from '@/services/queryTimeout'
import type {
  CourseSummary,
  CourseWithStructure,
  LessonSummary,
  ModuleRow,
  ModuleWithLessons,
} from '@/types/database'

const courseColumns = 'id, slug, title, description, level, estimated_minutes, position'
const moduleColumns = 'id, course_id, slug, title, description, position'
const lessonColumns = 'id, module_id, slug, title, summary, prerequisites, estimated_minutes, difficulty, position'

export const courseKeys = {
  all: ['courses'] as const,
  structure: () => [...courseKeys.all, 'structure'] as const,
  detail: (slug: string) => [...courseKeys.all, 'detail', slug] as const,
}

function buildCourseStructures(
  courses: CourseSummary[],
  modules: ModuleRow[],
  lessons: LessonSummary[],
): CourseWithStructure[] {
  const lessonsByModule = new Map<string, LessonSummary[]>()
  for (const lesson of lessons) {
    const existing = lessonsByModule.get(lesson.module_id) ?? []
    existing.push(lesson)
    lessonsByModule.set(lesson.module_id, existing)
  }
  for (const list of lessonsByModule.values()) {
    list.sort((a, b) => a.position - b.position)
  }

  const modulesByCourse = new Map<string, ModuleWithLessons[]>()
  for (const mod of modules) {
    const existing = modulesByCourse.get(mod.course_id) ?? []
    existing.push({
      ...mod,
      lessons: lessonsByModule.get(mod.id) ?? [],
    })
    modulesByCourse.set(mod.course_id, existing)
  }
  for (const list of modulesByCourse.values()) {
    list.sort((a, b) => a.position - b.position)
  }

  return [...courses]
    .sort((a, b) => a.position - b.position)
    .map((course) => ({
      ...course,
      modules: modulesByCourse.get(course.id) ?? [],
    }))
}

export async function fetchAllCoursesWithStructure(): Promise<CourseWithStructure[]> {
  const client = requireSupabaseClient()

  const [coursesRes, modulesRes, lessonsRes] = await Promise.all([
    withQueryTimeout((signal) =>
      client.from('courses').select(courseColumns).order('position', { ascending: true }).abortSignal(signal),
    ),
    withQueryTimeout((signal) =>
      client.from('modules').select(moduleColumns).order('position', { ascending: true }).abortSignal(signal),
    ),
    withQueryTimeout((signal) =>
      client.from('lessons').select(lessonColumns).order('position', { ascending: true }).abortSignal(signal),
    ),
  ])

  if (coursesRes.error) {
    throw new Error(coursesRes.error.message)
  }
  if (modulesRes.error) {
    throw new Error(modulesRes.error.message)
  }
  if (lessonsRes.error) {
    throw new Error(lessonsRes.error.message)
  }

  return buildCourseStructures(
    coursesRes.data ?? [],
    modulesRes.data ?? [],
    lessonsRes.data ?? [],
  )
}

export async function fetchCourseBySlug(slug: string): Promise<CourseWithStructure | null> {
  const client = requireSupabaseClient()

  const courseRes = await withQueryTimeout((signal) =>
    client.from('courses').select(courseColumns).eq('slug', slug).abortSignal(signal).maybeSingle(),
  )

  if (courseRes.error) {
    throw new Error(courseRes.error.message)
  }
  if (!courseRes.data) {
    return null
  }

  const course = courseRes.data
  const modulesRes = await withQueryTimeout((signal) =>
    client
      .from('modules')
      .select(moduleColumns)
      .eq('course_id', course.id)
      .order('position', { ascending: true })
      .abortSignal(signal),
  )

  if (modulesRes.error) {
    throw new Error(modulesRes.error.message)
  }

  const modules = modulesRes.data ?? []
  const moduleIds = modules.map((m) => m.id)

  let lessons: LessonSummary[] = []
  if (moduleIds.length > 0) {
    const lessonsRes = await withQueryTimeout((signal) =>
      client
        .from('lessons')
        .select(lessonColumns)
        .in('module_id', moduleIds)
        .order('position', { ascending: true })
        .abortSignal(signal),
    )

    if (lessonsRes.error) {
      throw new Error(lessonsRes.error.message)
    }
    lessons = lessonsRes.data ?? []
  }

  const built = buildCourseStructures([course], modules, lessons)
  return built[0] ?? null
}

export function useCoursesWithStructure(enabled = true) {
  return useQuery({
    queryKey: courseKeys.structure(),
    queryFn: fetchAllCoursesWithStructure,
    enabled: enabled && isSupabaseConfigured,
    staleTime: 60_000,
  })
}

export function useCourseBySlug(slug: string | undefined, enabled = true) {
  return useQuery({
    queryKey: courseKeys.detail(slug ?? ''),
    queryFn: () => fetchCourseBySlug(slug ?? ''),
    enabled: Boolean(slug) && enabled && isSupabaseConfigured,
    staleTime: 60_000,
  })
}
