import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TutorPanel } from './TutorPanel'
import { TutorError } from '@/services/aiTutor'

const api = vi.hoisted(() => ({ ask: vi.fn(), quota: vi.fn(), history: vi.fn(), clear: vi.fn(), save: vi.fn() }))
vi.mock('@/services/aiTutor', async (original) => ({ ...await original<typeof import('@/services/aiTutor')>(),
  askTutor: api.ask, fetchTutorQuota: api.quota, fetchTutorHistory: api.history, clearTutorHistory: api.clear }))
vi.mock('@/services/flashcards', () => ({ useCreateFlashcard: () => ({ isPending: false, isError: false, mutate: api.save }) }))

const lessonId = 'a7000000-0000-4000-8000-000000000001'
const userId = 'a7000000-0000-4000-8000-000000000002'
const reference = { id: 'S1', lesson_id: lessonId, lesson_title: 'Bài học', course_slug: 'ai', module_slug: 'module', lesson_slug: 'lesson', document_title: 'Tài liệu A', page_start: 4, page_end: 6 }
const messages = [
  { id: 'question', user_id: userId, lesson_id: lessonId, role: 'user', mode: 'explain', content: 'Câu hỏi trước', citations: [], created_at: '' },
  { id: 'answer', user_id: userId, lesson_id: lessonId, role: 'assistant', mode: 'explain', content: '## Theo tài liệu\n\n**Nội dung** [S1]\n\n## Kiến thức bổ sung\n\nVí dụ', citations: [reference], created_at: '' },
]
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}><MemoryRouter><TutorPanel lessonId={lessonId} lessonTitle="Bài học" userId={userId} /></MemoryRouter></QueryClientProvider>)
}
beforeEach(() => {
  vi.clearAllMocks()
  api.quota.mockResolvedValue({ enabled: true, remaining: 19, daily_limit: 20, max_input_chars: 2000 })
  api.history.mockResolvedValue([])
  api.clear.mockResolvedValue(undefined)
})
describe('tutor panel', () => {
  it('shows disclosure, modes, remaining quota and empty history', async () => {
    show()
    expect(screen.getByText(/được gửi đến Google Gemini/)).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(5)
    expect(await screen.findByText('Còn 19/20 lượt hỏi hôm nay (UTC).')).toBeInTheDocument()
    expect(screen.getByText('Hãy đặt câu hỏi về bài học để bắt đầu.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeDisabled()
  })
  it('blocks submissions after daily quota is exhausted', async () => {
    api.quota.mockResolvedValue({ enabled: true, remaining: 0, daily_limit: 20, max_input_chars: 2000 })
    show()
    expect(await screen.findByText(/Bạn đã hết lượt hỏi hôm nay/)).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Câu hỏi' } })
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeDisabled()
    expect(api.ask).not.toHaveBeenCalled()
  })
  it.each(['quota_exceeded', 'provider_quota', 'ai_unavailable', 'concurrency_exceeded'])('keeps the lesson tool usable after %s', async (code) => {
    api.ask.mockRejectedValue(new TutorError(code))
    show()
    await screen.findByText(/Còn 19\/20/)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Câu hỏi' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(new TutorError(code).message)
    expect(screen.getByRole('textbox')).toHaveValue('Câu hỏi')
  })
  it('renders safe Markdown, citation lesson links and saves a personal flashcard', async () => {
    api.history.mockResolvedValue(messages)
    show()
    const link = await screen.findByRole('link', { name: /Tài liệu A · tr. 4–6/ })
    expect(link).toHaveAttribute('href', '/learn/ai/module/lesson')
    expect(screen.getByText('Nội dung').tagName).toBe('STRONG')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thành flashcard' }))
    expect(api.save).toHaveBeenCalledWith({ lessonId, ownerId: userId, front: 'Câu hỏi trước', back: messages[1].content }, expect.any(Object))
  })
  it('clears only the current user and lesson history', async () => {
    api.history.mockResolvedValue(messages)
    show()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Xóa lịch sử bài này' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Xóa lịch sử bài này' }))
    await waitFor(() => expect(api.clear).toHaveBeenCalledWith(lessonId, userId))
    expect(await screen.findByText('Hãy đặt câu hỏi về bài học để bắt đầu.')).toBeInTheDocument()
    expect(screen.queryByText('Câu hỏi trước')).not.toBeInTheDocument()
  })
  it('passes only selected mode and optional own quiz context and renders the answer', async () => {
    api.ask.mockResolvedValue({ content: '## Theo tài liệu\n\nTrả lời [S1]', citations: [reference], remaining: 18 })
    show()
    await screen.findByText(/Còn 19\/20/)
    fireEvent.change(screen.getByLabelText('Chế độ gia sư'), { target: { value: 'socratic' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Câu hỏi mới' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }))
    await screen.findByRole('link', { name: /Tài liệu A/ })
    expect(api.ask).toHaveBeenCalledWith({ lesson_id: lessonId, question: 'Câu hỏi mới', mode: 'socratic', include_weak_areas: true }, expect.anything())
    expect(screen.getByRole('textbox')).toHaveValue('')
  })
  it('shows loading and disables repeated submissions while pending', async () => {
    api.ask.mockReturnValue(new Promise(() => {}))
    show()
    await screen.findByText(/Còn 19\/20/)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Hỏi' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }))
    expect(await screen.findByText('Gia sư đang đọc nội dung bài học…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đang trả lời…' })).toBeDisabled()
  })
})
