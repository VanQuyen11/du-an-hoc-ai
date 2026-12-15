import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ReviewSession } from '@/features/flashcards/ReviewSession'
import type {
  FlashcardRating,
  FlashcardReviewRow,
  FlashcardRow,
} from '@/types/database'

const reviewFlashcardMock = vi.fn()

vi.mock('@/services/flashcards', () => ({
  useReviewFlashcard: () => ({
    isPending: false,
    mutate: (
      input: { flashcardId: string; rating: FlashcardRating },
      options?: { onSuccess?: (row: FlashcardReviewRow) => void },
    ) => {
      const result = reviewFlashcardMock(input) as FlashcardReviewRow
      options?.onSuccess?.(result)
    },
  }),
}))

const SAMPLE_CARDS: FlashcardRow[] = [
  {
    id: 'card-1',
    lesson_id: 'lesson-1',
    owner_id: null,
    front: 'Gradient Descent là gì?',
    back: 'Thuật toán tối ưu hóa theo hướng ngược gradient.',
    source_document_id: null,
    page_start: 5,
    page_end: 6,
    created_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'card-2',
    lesson_id: 'lesson-1',
    owner_id: 'user-1',
    front: 'Overfitting là gì?',
    back: 'Mô hình học quá khớp dữ liệu huấn luyện và kém tổng quát.',
    source_document_id: null,
    page_start: null,
    page_end: null,
    created_at: '2026-12-02T00:00:00Z',
  },
]

describe('ReviewSession', () => {
  it('gọi review_flashcard với đúng mức đánh giá và hiển thị ngày ôn tập tiếp theo', async () => {
    const user = userEvent.setup()

    reviewFlashcardMock.mockReturnValueOnce({
      user_id: 'user-1',
      flashcard_id: 'card-1',
      ease: 2.65,
      interval_days: 6,
      repetitions: 2,
      due_at: '2026-12-21T00:00:00Z',
      last_rating: 'easy',
      reviewed_at: '2026-12-15T07:00:00Z',
    } satisfies FlashcardReviewRow)

    reviewFlashcardMock.mockReturnValueOnce({
      user_id: 'user-1',
      flashcard_id: 'card-2',
      ease: 2.3,
      interval_days: 1,
      repetitions: 0,
      due_at: '2026-12-16T00:00:00Z',
      last_rating: 'again',
      reviewed_at: '2026-12-15T07:01:00Z',
    } satisfies FlashcardReviewRow)

    render(
      <MemoryRouter>
        <ReviewSession
          cards={SAMPLE_CARDS}
          userId="user-1"
          onRefreshQueue={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Gradient Descent là gì?')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Xem đáp án' }))
    expect(
      screen.getByText('Thuật toán tối ưu hóa theo hướng ngược gradient.'),
    ).toBeInTheDocument()
    const firstRotatingCard = screen.getByRole('button', { pressed: true }).firstElementChild

    await user.click(screen.getByRole('button', { name: /Dễ/i }))

    expect(reviewFlashcardMock).toHaveBeenNthCalledWith(1, {
      flashcardId: 'card-1',
      rating: 'easy',
    })

    await waitFor(() => {
      expect(screen.getByText(/Sau 6 ngày/)).toBeInTheDocument()
      expect(screen.getByText(/21\/12\/2026/)).toBeInTheDocument()
    })

    expect(screen.getByText('Overfitting là gì?')).toBeInTheDocument()
    const nextCard = screen.getByRole('button', { pressed: false })
    expect(firstRotatingCard).not.toBeInTheDocument()
    expect(nextCard).toHaveAccessibleName('Đang xem mặt trước, nhấn để lật xem đáp án')
    expect(nextCard.firstElementChild).toHaveStyle({ transform: 'rotateY(0deg)' })
    await user.click(screen.getByRole('button', { name: 'Xem đáp án' }))
    await user.click(screen.getByRole('button', { name: /Quên/i }))

    expect(reviewFlashcardMock).toHaveBeenNthCalledWith(2, {
      flashcardId: 'card-2',
      rating: 'again',
    })

    await waitFor(() => {
      expect(
        screen.getByText('Hoàn thành phiên ôn tập hôm nay'),
      ).toBeInTheDocument()
      expect(screen.getByText(/16\/12\/2026/)).toBeInTheDocument()
    })
  })
})
