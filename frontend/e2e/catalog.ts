import type { Backend } from './backend'

interface Course { id: string; slug: string; title: string; position: number }
interface Module { id: string; course_id: string; slug: string; position: number }
export interface Lesson { id: string; module_id: string; slug: string; title: string; summary: string | null; content_md: string | null; position: number }
export interface RoutedLesson extends Lesson { path: string; course: Course }
export interface Source { lesson_id: string; document_id: string; page_start: number; page_end: number; documents: { title: string; shareable: boolean } }
export interface Question { id: string; type: 'single' | 'multiple' | 'true_false'; prompt: string; question_options: Array<{ label: string; is_correct: boolean }> }
export interface Quiz { id: string; lesson_id: string; questions: Question[] }
export interface Video { lesson_id: string; role: string; videos: { title: string; youtube_id: string; status: string } }
export interface Catalog { lessons: RoutedLesson[]; sources: Source[]; quizzes: Quiz[]; videos: Video[] }

export async function loadCatalog(backend: Backend): Promise<Catalog> {
  const [courses, modules, lessons, sources, quizzes, videos] = await Promise.all([
    backend.rest<Course[]>('courses', { select: 'id,slug,title,position', order: 'position,id' }),
    backend.rest<Module[]>('modules', { select: 'id,course_id,slug,position', order: 'position,id' }),
    backend.rest<Lesson[]>('lessons', { select: 'id,module_id,slug,title,summary,content_md,position', order: 'position,id' }),
    backend.rest<Source[]>('lesson_sources', { select: 'lesson_id,document_id,page_start,page_end,documents(title,shareable)' }),
    backend.rest<Quiz[]>('quizzes', { select: 'id,lesson_id,questions(id,type,prompt,question_options(label,is_correct))', kind: 'eq.practice', order: 'position,id' }),
    backend.rest<Video[]>('lesson_videos', { select: 'lesson_id,role,videos(title,youtube_id,status)', order: 'role' }),
  ])
  const routed = courses.flatMap((course) => modules.filter((module) => module.course_id === course.id).flatMap((module) =>
    lessons.filter((lesson) => lesson.module_id === module.id).map((lesson) => ({
      ...lesson, course,
      path: `/learn/${encodeURIComponent(course.slug)}/${encodeURIComponent(module.slug)}/${encodeURIComponent(lesson.slug)}`,
    })),
  ))
  if (!routed.length) throw new Error('E2E: the real project has no course lessons to exercise.')
  return { lessons: routed, sources, quizzes, videos }
}

export function requireItem<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new Error(`E2E content prerequisite: ${message}`)
  return value
}
