import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchAllCoursesWithStructure, fetchCourseBySlug } from '@/services/courses'
import { fetchLessonById, fetchLessonExtras } from '@/services/lessons'
import { fetchLessonFlashcards, fetchReviewQueue } from '@/services/flashcards'
import { fetchUserProgress } from '@/services/progress'
import { fetchLessonPracticeQuiz } from '@/services/quizzes'
import { fetchGroupCatalog } from '@/services/groups'
import { fetchAdminLessons } from '@/services/admin'
import { searchAll } from '@/services/search'

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  requireSupabaseClient: () => mocks,
}))

type RecordedQuery = {
  table: string
  columns: string[]
  filters: Array<[string, unknown]>
  single: boolean
}

const courseColumns = ['id', 'slug', 'title', 'description', 'level', 'estimated_minutes', 'position']
const moduleColumns = ['id', 'course_id', 'slug', 'title', 'description', 'position']
const lessonColumns = ['id', 'module_id', 'slug', 'title', 'summary', 'prerequisites', 'estimated_minutes', 'difficulty', 'position']
const flashcardColumns = ['id', 'lesson_id', 'owner_id', 'front', 'back', 'source_document_id', 'page_start', 'page_end', 'created_at']

describe('service projections', () => {
  let queries: RecordedQuery[]
  let rows: Record<string, Record<string, unknown>[]>

  beforeEach(() => {
    vi.resetAllMocks()
    queries = []
    rows = {
      courses: [{ id: 'c1', slug: 'course', position: 1 }],
      modules: [{ id: 'm1', course_id: 'c1', position: 1 }],
      lessons: [{ id: 'l1', module_id: 'm1', position: 1, prerequisites: ['intro'] }],
      lesson_videos: [{ lesson_id: 'l1', video_id: 'v1', role: 'primary', score: 1 }],
      lesson_sources: [{ lesson_id: 'l1', document_id: 'd1', page_start: 1, page_end: 2 }],
      videos: [{ id: 'v1', youtube_id: 'dQw4w9WgXcQ' }],
      documents: [{ id: 'd1', title: 'Document', storage_path: 'book.pdf', shareable: true }],
      quizzes: [{ id: 'q1', lesson_id: 'l1' }],
      questions: [{ id: 'question1', quiz_id: 'q1', source_document_id: 'd1' }],
    }
    const request = (table: string) => {
      const query: RecordedQuery = { table, columns: [], filters: [], single: false }
      queries.push(query)
      const builder = {
        select: (columns: string) => {
          query.columns = columns.replaceAll(' ', '').split(',')
          return builder
        },
        eq: (column: string, value: unknown) => { query.filters.push([column, value]); return builder },
        in: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        abortSignal: vi.fn().mockReturnThis(),
        maybeSingle: () => { query.single = true; return builder },
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve({ data: query.single ? rows[table]?.[0] ?? null : rows[table] ?? [], error: null })
            .then(resolve, reject),
      }
      return builder
    }
    mocks.from.mockImplementation(request)
    mocks.rpc.mockImplementation(request)
  })

  function expectListColumns(table: string, columns: string[]) {
    expect(queries.filter((query) => query.table === table).map((query) => query.columns)).toEqual([columns])
    for (const query of queries) {
      expect(query.columns).not.toEqual([])
      expect(query.columns).not.toContain('*')
      expect(query.columns).not.toContain('content_md')
      expect(query.columns).not.toContain('search_vector')
      expect(query.columns).not.toContain('search_title')
    }
  }

  it.each([fetchAllCoursesWithStructure, () => fetchCourseBySlug('course')])(
    'keeps course structures small and retains roadmap prerequisites',
    async (fetch) => {
      const result = await fetch()
      const course = Array.isArray(result) ? result[0] : result
      expect(course?.modules[0].lessons[0].prerequisites).toEqual(['intro'])
      expectListColumns('courses', courseColumns)
      expectListColumns('modules', moduleColumns)
      expectListColumns('lessons', lessonColumns)
    },
  )

  it('loads content only for a single lesson ID', async () => {
    rows.lessons[0].content_md = '# Selected lesson'
    await expect(fetchLessonById('l1')).resolves.toMatchObject({ content_md: '# Selected lesson' })
    expect(queries).toHaveLength(1)
    expect(queries[0].single).toBe(true)
    expect(queries[0].filters).toEqual([['id', 'l1']])
    expect(queries[0].columns).toEqual([
      'id', 'module_id', 'slug', 'title', 'summary', 'objectives', 'prerequisites',
      'content_md', 'key_takeaways', 'estimated_minutes', 'difficulty', 'position',
    ])
    rows.lessons = []
    await expect(fetchLessonById('missing')).resolves.toBeNull()
  })

  it('loads only video and document fields used by the workspace', async () => {
    const extras = await fetchLessonExtras('l1')
    expect(extras.sources[0].document?.storage_path).toBe('book.pdf')
    expectListColumns('lesson_videos', ['lesson_id', 'video_id', 'role', 'score', 'reason'])
    expectListColumns('lesson_sources', ['lesson_id', 'document_id', 'page_start', 'page_end'])
    expectListColumns('videos', ['id', 'youtube_id', 'title', 'channel', 'duration_seconds', 'status'])
    expectListColumns('documents', ['id', 'title', 'storage_path', 'shareable'])
  })

  it.each([() => fetchLessonFlashcards('l1'), () => fetchReviewQueue(20)])(
    'projects flashcard lists without generated search columns',
    async (fetch) => {
      await fetch()
      expectListColumns(queries[0].table, flashcardColumns)
    },
  )

  it('projects progress explicitly', async () => {
    await fetchUserProgress('u1')
    expectListColumns('learning_progress', ['user_id', 'lesson_id', 'status', 'last_video_seconds', 'updated_at'])
  })

  it('keeps quiz, question, option and source lookups explicit', async () => {
    await fetchLessonPracticeQuiz('l1')
    expectListColumns('quizzes', ['id', 'lesson_id', 'title', 'kind', 'position'])
    expectListColumns('questions', [
      'id', 'quiz_id', 'type', 'prompt', 'difficulty', 'source_document_id', 'page_start', 'page_end', 'position',
    ])
    expectListColumns('question_options', ['id', 'question_id', 'label', 'position'])
    expectListColumns('documents', ['id', 'title'])
  })

  it('keeps group catalog lookups small', async () => {
    await fetchGroupCatalog()
    expectListColumns('lessons', ['id', 'title', 'module_id'])
    expectListColumns('modules', ['id', 'title'])
  })

  it('keeps admin lesson lists separate from editable content', async () => {
    await fetchAdminLessons()
    expectListColumns('lessons', ['id', 'module_id', 'slug', 'title', 'position', 'module:modules(title', 'position)'])
  })

  it('requests search result metadata without full lesson content', async () => {
    await searchAll('lesson')
    expect(mocks.rpc).toHaveBeenCalledWith('search_all', { q: 'lesson', limit_n: 100 })
  })
})
