import { describe, expect, it, vi } from 'vitest'
import { isInaccessible, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { LessonFlashcardsPanel } from '@/features/flashcards/LessonFlashcardsPanel'
import type { FlashcardRow } from '@/types/database'

const cards: FlashcardRow[] = [
  {
    id: 'card-1',
    lesson_id: 'lesson-1',
    owner_id: null,
    front: 'Câu hỏi đầu tiên',
    back: 'Đáp án đầu tiên',
    source_document_id: null,
    page_start: null,
    page_end: null,
    created_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'card-2',
    lesson_id: 'lesson-1',
    owner_id: null,
    front: 'Câu hỏi tiếp theo',
    back: 'Đáp án tiếp theo',
    source_document_id: null,
    page_start: null,
    page_end: null,
    created_at: '2026-12-01T00:00:00Z',
  },
]

vi.mock('@/services/flashcards', () => ({
  useLessonFlashcards: () => ({ data: cards, isLoading: false, isError: false }),
  useCreateFlashcard: () => ({ isPending: false }),
  useUpdateFlashcard: () => ({ isPending: false }),
  useDeleteFlashcard: () => ({ isPending: false }),
}))

describe('LessonFlashcardsPanel', () => {
  it('lật thẻ và hiện ngay mặt trước khi chuyển tới hoặc lui', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LessonFlashcardsPanel lessonId="lesson-1" userId="user-1" />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { pressed: false }))
    expect(isInaccessible(screen.getByText('Đáp án đầu tiên'))).toBe(false)
    const firstRotatingCard = screen.getByRole('button', { pressed: true }).firstElementChild

    await user.click(screen.getByRole('button', { name: 'Thẻ tiếp theo' }))
    expect(firstRotatingCard).not.toBeInTheDocument()
    expect(screen.getByRole('button', { pressed: false }).firstElementChild).toHaveStyle({ transform: 'rotateY(0deg)' })
    expect(isInaccessible(screen.getByText('Câu hỏi tiếp theo'))).toBe(false)
    expect(isInaccessible(screen.getByText('Đáp án tiếp theo'))).toBe(true)

    await user.click(screen.getByRole('button', { pressed: false }))
    const secondRotatingCard = screen.getByRole('button', { pressed: true }).firstElementChild
    await user.click(screen.getByRole('button', { name: 'Thẻ trước' }))
    expect(secondRotatingCard).not.toBeInTheDocument()
    expect(screen.getByRole('button', { pressed: false }).firstElementChild).toHaveStyle({ transform: 'rotateY(0deg)' })
    expect(isInaccessible(screen.getByText('Câu hỏi đầu tiên'))).toBe(false)
    expect(isInaccessible(screen.getByText('Đáp án đầu tiên'))).toBe(true)
  })
})
