import { describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LessonQuiz } from '@/features/quizzes/LessonQuiz'
import type {
  QuizAttemptRow,
  QuizWithQuestions,
  SubmitQuizAttemptResult,
} from '@/types/database'

const fetchQuizMock = vi.fn()
const fetchAttemptsMock = vi.fn()
const submitQuizMock = vi.fn()

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  requireSupabaseClient: vi.fn(),
}))

vi.mock('@/services/quizzes', async () => {
  const actual = await vi.importActual<typeof import('@/services/quizzes')>(
    '@/services/quizzes',
  )
  return {
    ...actual,
    useLessonPracticeQuiz: (lessonId: string | undefined) => ({
      data: lessonId ? fetchQuizMock(lessonId) : undefined,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    }),
    useQuizAttempts: (quizId: string | undefined) => ({
      data: quizId ? fetchAttemptsMock(quizId) : [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    }),
    useSubmitQuizAttempt: () => ({
      isPending: false,
      mutate: (
        vars: { quizId: string; answers: Array<{ question_id: string; option_ids: string[] }> },
        options?: { onSuccess?: (data: SubmitQuizAttemptResult) => void },
      ) => {
        const res = submitQuizMock(vars) as SubmitQuizAttemptResult
        options?.onSuccess?.(res)
      },
    }),
  }
})

const QUIZ_DATA: QuizWithQuestions = {
  id: 'quiz-1',
  lesson_id: 'lesson-1',
  title: 'Kiểm tra nhanh hồi quy tuyến tính',
  kind: 'practice',
  position: 1,
  questions: [
    {
      id: 'q1',
      quiz_id: 'quiz-1',
      type: 'single',
      prompt: 'Hàm mất mát phổ biến cho hồi quy tuyến tính là gì?',
      difficulty: 'beginner',
      source_document_id: 'doc-1',
      page_start: 12,
      page_end: 14,
      position: 1,
      options: [
        { id: 'q1-a', question_id: 'q1', label: 'MSE', position: 1 },
        { id: 'q1-b', question_id: 'q1', label: 'Cross-Entropy', position: 2 },
      ],
    },
    {
      id: 'q2',
      quiz_id: 'quiz-1',
      type: 'multiple',
      prompt: 'Chọn các giả định của mô hình tuyến tính cổ điển.',
      difficulty: 'intermediate',
      source_document_id: 'doc-1',
      page_start: 18,
      page_end: 18,
      position: 2,
      options: [
        { id: 'q2-a', question_id: 'q2', label: 'Quan hệ tuyến tính', position: 1 },
        { id: 'q2-b', question_id: 'q2', label: 'Phương sai sai số không đổi', position: 2 },
        { id: 'q2-c', question_id: 'q2', label: 'Biến mục tiêu nhị phân', position: 3 },
      ],
    },
  ],
}

const ATTEMPTS: QuizAttemptRow[] = [
  {
    id: 'att-0',
    user_id: 'u1',
    quiz_id: 'quiz-1',
    correct: 1,
    total: 2,
    score: 50,
    submitted_at: '2026-12-10T09:00:00Z',
  },
]

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe('LessonQuiz', () => {
  it('chấm bài qua RPC mà không cần is_correct trước khi nộp và hỗ trợ làm lại câu sai', async () => {
    const user = userEvent.setup()

    expect('is_correct' in QUIZ_DATA.questions[0].options[0]).toBe(false)
    expect('explanation' in QUIZ_DATA.questions[0]).toBe(false)

    fetchQuizMock.mockReturnValue({
      quiz: QUIZ_DATA,
      documentTitles: { 'doc-1': 'Giáo trình Học máy' },
    })
    fetchAttemptsMock.mockReturnValue(ATTEMPTS)

    submitQuizMock.mockReturnValueOnce({
      attempt_id: 'att-1',
      correct: 1,
      total: 2,
      score: 50,
      results: [
        {
          question_id: 'q1',
          is_correct: true,
          correct_option_ids: ['q1-a'],
          explanation: 'MSE đo trung bình bình phương sai số dự đoán.',
          source_document_id: 'doc-1',
          page_start: 12,
          page_end: 14,
        },
        {
          question_id: 'q2',
          is_correct: false,
          correct_option_ids: ['q2-a', 'q2-b'],
          explanation: 'Mô hình tuyến tính cần quan hệ tuyến tính và phương sai đồng nhất.',
          source_document_id: 'doc-1',
          page_start: 18,
          page_end: 18,
        },
      ],
    } satisfies SubmitQuizAttemptResult)

    renderWithQuery(<LessonQuiz lessonId="lesson-1" userId="u1" />)

    expect(
      screen.getByText('Hàm mất mát phổ biến cho hồi quy tuyến tính là gì?'),
    ).toBeInTheDocument()
    expect(screen.getByText('1/2 câu đúng')).toBeInTheDocument()

    await user.click(screen.getByLabelText('MSE'))
    await user.click(screen.getByLabelText('Biến mục tiêu nhị phân'))
    await user.click(screen.getByRole('button', { name: 'Nộp bài' }))

    expect(submitQuizMock).toHaveBeenCalledWith({
      quizId: 'quiz-1',
      answers: [
        { question_id: 'q1', option_ids: ['q1-a'] },
        { question_id: 'q2', option_ids: ['q2-c'] },
      ],
    })

    await waitFor(() => {
      expect(screen.getByText(/Điểm số: 50%/)).toBeInTheDocument()
    })
    expect(
      screen.getByText(/MSE đo trung bình bình phương sai số dự đoán\./),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Giáo trình Học máy \(Trang 12–14\)/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Giáo trình Học máy \(Trang 18\)/),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Làm lại câu sai \(1\)/ }))

    expect(
      screen.queryByText('Hàm mất mát phổ biến cho hồi quy tuyến tính là gì?'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Chọn các giả định của mô hình tuyến tính cổ điển.'),
    ).toBeInTheDocument()

    submitQuizMock.mockReturnValueOnce({
      attempt_id: 'att-2',
      correct: 1,
      total: 2,
      score: 50,
      results: [
        {
          question_id: 'q2',
          is_correct: true,
          correct_option_ids: ['q2-a', 'q2-b'],
          explanation: 'Chính xác.',
          source_document_id: 'doc-1',
          page_start: 18,
          page_end: 18,
        },
      ],
    } satisfies SubmitQuizAttemptResult)

    await user.click(screen.getByLabelText('Quan hệ tuyến tính'))
    await user.click(screen.getByLabelText('Phương sai sai số không đổi'))
    await user.click(screen.getByRole('button', { name: 'Nộp bài' }))

    expect(submitQuizMock).toHaveBeenLastCalledWith({
      quizId: 'quiz-1',
      answers: [{ question_id: 'q2', option_ids: ['q2-a', 'q2-b'] }],
    })
    expect(screen.getByText('Kết quả làm lại: 1/1 câu đúng')).toBeInTheDocument()
  })
})
