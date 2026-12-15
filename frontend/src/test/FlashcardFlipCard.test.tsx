import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isInaccessible, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FlashcardFlipCard } from '@/features/flashcards/FlashcardFlipCard'
import type { FlashcardRow } from '@/types/database'

const reducedMotion = vi.hoisted(() => ({ value: false }))

vi.mock('framer-motion', () => ({
  useReducedMotion: () => reducedMotion.value,
}))

const CARD: FlashcardRow = {
  id: 'card-1',
  lesson_id: 'lesson-1',
  owner_id: null,
  front: 'Gradient Descent là gì?',
  back: 'Thuật toán tối ưu hóa.\nDi chuyển ngược gradient.\nLặp lại đến khi hội tụ.',
  source_document_id: null,
  page_start: 5,
  page_end: 6,
  created_at: '2026-12-01T00:00:00Z',
}

function InteractiveCard() {
  const [flipped, setFlipped] = useState(false)
  return <FlashcardFlipCard card={CARD} flipped={flipped} onToggleFlip={() => setFlipped((value) => !value)} />
}

describe('FlashcardFlipCard', () => {
  beforeEach(() => { reducedMotion.value = false })

  it('lật hai chiều, giữ cả hai mặt trong grid và chỉ đọc mặt đang hiển thị', async () => {
    const user = userEvent.setup()
    render(<InteractiveCard />)
    const button = screen.getByRole('button', { name: 'Đang xem mặt trước, nhấn để lật xem đáp án' })
    const front = screen.getByText(CARD.front)
    const back = screen.getByText(/Thuật toán tối ưu hóa/)
    const frontFace = front.closest('[aria-hidden]')
    const backFace = back.closest('[aria-hidden]')
    const rotatingCard = frontFace?.parentElement

    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).toHaveStyle({ perspective: '1200px' })
    expect(rotatingCard).toHaveClass('grid')
    expect(rotatingCard).toHaveStyle({ transformStyle: 'preserve-3d', transition: 'transform 0.45s ease' })
    expect(frontFace).toHaveStyle({ gridArea: '1 / 1', backfaceVisibility: 'hidden' })
    expect(backFace).toHaveStyle({ gridArea: '1 / 1', backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' })
    expect(isInaccessible(front)).toBe(false)
    expect(isInaccessible(back)).toBe(true)

    await user.click(button)

    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveAccessibleName('Đang xem mặt sau, nhấn để lật về mặt trước')
    expect(rotatingCard).toHaveStyle({ transform: 'rotateY(180deg)' })
    expect(isInaccessible(front)).toBe(true)
    expect(isInaccessible(back)).toBe(false)
    expect(screen.getByText(CARD.front)).toBe(front)
    expect(screen.getByText(/Thuật toán tối ưu hóa/)).toBe(back)

    await user.click(button)

    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(rotatingCard).toHaveStyle({ transform: 'rotateY(0deg)' })
    expect(isInaccessible(front)).toBe(false)
    expect(isInaccessible(back)).toBe(true)
  })

  it.each(['{Enter}', ' '])('lật bằng phím %s và giữ focus trên thẻ', async (key) => {
    const user = userEvent.setup()
    render(<InteractiveCard />)
    const button = screen.getByRole('button')
    await user.tab()
    expect(button).toHaveFocus()
    await user.keyboard(key)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveFocus()
    await user.keyboard(key)
    expect(button).toHaveAttribute('aria-pressed', 'false')
  })

  it('đổi mặt tức thì khi bật prefers-reduced-motion', async () => {
    reducedMotion.value = true
    const user = userEvent.setup()
    render(<InteractiveCard />)
    const button = screen.getByRole('button')
    const rotatingCard = button.firstElementChild
    expect(rotatingCard).toHaveStyle({ transition: 'none' })
    await user.click(button)
    expect(rotatingCard).toHaveStyle({ transform: 'rotateY(180deg)', transition: 'none' })
    expect(isInaccessible(screen.getByText(/Thuật toán tối ưu hóa/))).toBe(false)
    await user.click(button)
    expect(rotatingCard).toHaveStyle({ transform: 'rotateY(0deg)', transition: 'none' })
  })

  it('thay phần xoay khi chuyển thẻ để mặt trước xuất hiện ngay', () => {
    const { rerender } = render(<FlashcardFlipCard card={CARD} flipped onToggleFlip={vi.fn()} />)
    const rotatingCard = screen.getByRole('button').firstElementChild
    rerender(<FlashcardFlipCard card={{ ...CARD, id: 'card-2', front: 'Câu hỏi tiếp theo' }} flipped={false} onToggleFlip={vi.fn()} />)
    expect(rotatingCard).not.toBeInTheDocument()
    expect(screen.getByRole('button').firstElementChild).toHaveStyle({ transform: 'rotateY(0deg)' })
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false')
    expect(isInaccessible(screen.getByText('Câu hỏi tiếp theo'))).toBe(false)
  })
})
