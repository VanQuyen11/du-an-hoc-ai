import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import LearningWorkspacePage from '@/pages/LearningWorkspacePage'
import { LessonSourcesTab } from '@/features/learning/LessonSourcesTab'
import type { LessonSourceWithDocument } from '@/types/database'

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  failDetail: false,
  detailGate: null as Promise<void> | null,
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  requireSupabaseClient: () => ({ from: mocks.from }),
}))
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
}))
vi.mock('@/features/learning/FocusModeContext', () => ({
  useFocusMode: () => ({ focusMode: false, setFocusMode: vi.fn(), toggleFocusMode: vi.fn() }),
}))
vi.mock('@/features/ai-tutor/WorkspaceRightPanel', () => ({
  WorkspaceRightPanel: (props: { sources: LessonSourceWithDocument[]; sourcesLoading: boolean }) => (
    <LessonSourcesTab sources={props.sources} isLoading={props.sourcesLoading} />
  ),
}))
vi.mock('@/features/groups/LessonDiscussionsPanel', () => ({
  LessonDiscussionsPanel: () => null,
}))

describe('workspace lesson queries', () => {
  let client: QueryClient
  let queries: Array<{ table: string; columns: string[]; filters: Record<string, unknown>; single: boolean }>

  beforeEach(() => {
    vi.resetAllMocks()
    mocks.failDetail = false
    mocks.detailGate = null
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    queries = []
    const lessons = ['first', 'second'].map((slug, index) => ({
      id: `l${index + 1}`, module_id: 'm1', slug, title: `${slug} lesson`,
      summary: `${slug} summary`, prerequisites: ['intro'], estimated_minutes: 10,
      difficulty: 'beginner', position: index,
      content_md: `## ${slug} content\n\n${slug} full markdown`,
      objectives: [`${slug} objective`], key_takeaways: [`${slug} takeaway`],
    }))
    const rows: Record<string, Record<string, unknown>[]> = {
      courses: [{ id: 'c1', slug: 'course', title: 'Course', description: null, level: 'beginner', estimated_minutes: 20, position: 1 }],
      modules: [{ id: 'm1', course_id: 'c1', slug: 'module', title: 'Module', description: null, position: 1 }],
      lessons,
      lesson_sources: [{ lesson_id: 'l1', document_id: 'd1', page_start: 1, page_end: 2 }],
      documents: [{ id: 'd1', title: 'Lesson source', storage_path: 'book.pdf', shareable: true }],
      quizzes: [{ id: 'q1', lesson_id: 'l1', title: 'Practice quiz', kind: 'practice', position: 1 }],
      questions: [{ id: 'question1', quiz_id: 'q1', type: 'single', prompt: 'Practice question', difficulty: null, source_document_id: 'd1', page_start: 1, page_end: 2, position: 1 }],
      question_options: [{ id: 'option1', question_id: 'question1', label: 'Answer', position: 1 }],
    }
    mocks.from.mockImplementation((table: string) => {
      const query = { table, columns: [] as string[], filters: {} as Record<string, unknown>, single: false }
      queries.push(query)
      const builder = {
        select: (columns: string) => { query.columns = columns.replaceAll(' ', '').split(','); return builder },
        eq: (column: string, value: unknown) => { query.filters[column] = value; return builder },
        in: (column: string, values: unknown[]) => { query.filters[column] = values; return builder },
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        abortSignal: vi.fn().mockReturnThis(),
        maybeSingle: () => { query.single = true; return builder },
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => (
          async () => {
            if (table === 'lessons' && query.single) {
              await mocks.detailGate
              if (mocks.failDetail) return { data: null, error: { message: 'Detail unavailable' } }
            }
            const selected = (rows[table] ?? [])
              .filter((row) => Object.entries(query.filters).every(([key, value]) =>
                Array.isArray(value) ? value.includes(row[key]) : row[key] === value,
              ))
              .map((row) => Object.fromEntries(query.columns.map((column) => [column, row[column]])))
            return { data: query.single ? selected[0] ?? null : selected, error: null }
          }
        )().then(resolve, reject),
      }
      return builder
    })
  })

  afterEach(() => { client.clear() })

  function renderWorkspace(path = '/learn/course/module/first') {
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/learn/:courseSlug/:moduleSlug/:lessonSlug" element={<LearningWorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  it('renders full content, objectives, takeaways, sources and quizzes from narrow queries', async () => {
    renderWorkspace()
    expect(await screen.findByRole('heading', { name: 'first content' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Mục tiêu học tập' })).getByText('first objective')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Điểm chính cần nhớ' })).getByText('first takeaway')).toBeInTheDocument()
    expect(await screen.findByText('Lesson source')).toBeInTheDocument()
    expect(await screen.findByText('Practice question')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tải tài liệu' })).toBeInTheDocument()
    expect(queries.filter((query) => query.columns.includes('content_md')).map((query) => query.filters.id)).toEqual(['l1'])
    expect(queries.find((query) => query.table === 'lessons' && !query.single)?.columns).not.toContain('content_md')

    fireEvent.click(screen.getByRole('link', { name: 'Bài tiếp theo' }))
    expect(await screen.findByRole('heading', { name: 'second content' })).toBeInTheDocument()
    expect(screen.queryByText('first full markdown')).not.toBeInTheDocument()
    expect(queries.filter((query) => query.columns.includes('content_md')).map((query) => query.filters.id)).toEqual(['l1', 'l2'])
  })

  it('waits for the full detail query before rendering the lesson', async () => {
    let release!: () => void
    mocks.detailGate = new Promise<void>((resolve) => { release = resolve })
    renderWorkspace()
    await waitFor(() => expect(queries.some((query) => query.single && query.table === 'lessons')).toBe(true))
    expect(screen.queryByRole('heading', { name: 'first lesson' })).not.toBeInTheDocument()
    expect(screen.queryByText('Chưa có nội dung bài học')).not.toBeInTheDocument()
    await act(async () => { release() })
    expect(await screen.findByRole('heading', { name: 'first content' })).toBeInTheDocument()
  })

  it('shows the existing error state for a detail failure and reloads it on retry', async () => {
    mocks.failDetail = true
    renderWorkspace()
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải bài học')
    mocks.failDetail = false
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByRole('heading', { name: 'first content' })).toBeInTheDocument()
  })

  it('does not fetch lesson content for an unknown route', async () => {
    renderWorkspace('/learn/course/module/missing')
    expect(await screen.findByText('Không tìm thấy bài học')).toBeInTheDocument()
    expect(queries.some((query) => query.columns.includes('content_md'))).toBe(false)
  })
})
