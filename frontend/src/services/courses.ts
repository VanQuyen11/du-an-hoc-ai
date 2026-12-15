import { useQuery } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import type {
  CourseRow,
  CourseWithStructure,
  LessonRow,
  ModuleRow,
  ModuleWithLessons,
} from '@/types/database'

export const courseKeys = {
  all: ['courses'] as const,
  structure: () => [...courseKeys.all, 'structure'] as const,
  detail: (slug: string) => [...courseKeys.all, 'detail', slug] as const,
}

function buildCourseStructures(
  courses: CourseRow[],
  modules: ModuleRow[],
  lessons: LessonRow[],
): CourseWithStructure[] {
  const lessonsByModule = new Map<string, LessonRow[]>()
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
    client.from('courses').select('*').order('position', { ascending: true }),
    client.from('modules').select('*').order('position', { ascending: true }),
    client.from('lessons').select('*').order('position', { ascending: true }),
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

  const courseRes = await client
    .from('courses')
    .select('*')
    .eq('slug', slug)
    .maybeSingle()

  if (courseRes.error) {
    throw new Error(courseRes.error.message)
  }
  if (!courseRes.data) {
    return null
  }

  const course = courseRes.data
  const modulesRes = await client
    .from('modules')
    .select('*')
    .eq('course_id', course.id)
    .order('position', { ascending: true })

  if (modulesRes.error) {
    throw new Error(modulesRes.error.message)
  }

  const modules = modulesRes.data ?? []
  const moduleIds = modules.map((m) => m.id)

  let lessons: LessonRow[] = []
  if (moduleIds.length > 0) {
    const lessonsRes = await client
      .from('lessons')
      .select('*')
      .in('module_id', moduleIds)
      .order('position', { ascending: true })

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
