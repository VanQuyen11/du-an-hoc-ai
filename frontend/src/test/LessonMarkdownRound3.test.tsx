import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LessonMarkdown } from '@/features/learning/LessonMarkdown'

describe('LessonMarkdown round 3 contract', () => {
  it('hiển thị đầy đủ 5 loại callout với nhãn tiếng Việt tương ứng', () => {
    const md = [
      '> [!NOTE]',
      '> Ghi chú quan trọng về khái niệm.',
      '',
      '> [!TIP]',
      '> Mẹo nhớ nhanh công thức.',
      '',
      '> [!WARNING]',
      '> Tránh chia cho 0 khi chuẩn hóa.',
      '',
      '> [!EXAMPLE]',
      '> Giả sử $x = 2$, ta thu được $y = 4$.',
      '',
      '> [!SOURCE]',
      '> Nguồn: Giáo trình Nhập môn AI, tr. 10–14',
    ].join('\n')

    const { container } = render(<LessonMarkdown content={md} />)

    expect(screen.getByLabelText('Ghi chú')).toBeInTheDocument()
    expect(screen.getByText('Ghi chú')).toBeInTheDocument()
    expect(screen.getByText('Ghi chú quan trọng về khái niệm.')).toBeInTheDocument()

    expect(screen.getByLabelText('Mẹo')).toBeInTheDocument()
    expect(screen.getByText('Mẹo')).toBeInTheDocument()

    expect(screen.getByLabelText('Cảnh báo')).toBeInTheDocument()
    expect(screen.getByText('Cảnh báo')).toBeInTheDocument()

    expect(screen.getByLabelText('Ví dụ')).toBeInTheDocument()
    expect(screen.getByText('Ví dụ')).toBeInTheDocument()

    const sourceAside = screen.getByLabelText('Nguồn')
    expect(sourceAside).toBeInTheDocument()
    expect(sourceAside).toHaveAttribute('data-callout-kind', 'source')
    expect(sourceAside.textContent).toContain('Nguồn:')
    expect(sourceAside.textContent).toContain('Giáo trình Nhập môn AI, tr. 10–14')
    expect(sourceAside.textContent).not.toContain('Nguồn: Nguồn:')
    expect(container.querySelectorAll('aside[data-callout-kind]')).toHaveLength(5)
  })

  it('thu gọn đáp án trong mục Tự kiểm tra và cập nhật aria-expanded khi bật tắt', async () => {
    const user = userEvent.setup()
    const md = [
      '## Tự kiểm tra',
      '',
      '### Câu 1: Hàm mất mát MSE là gì?',
      '',
      '> [!TIP]',
      '> Đáp án',
      '> MSE là trung bình bình phương sai số giữa dự đoán và giá trị thực.',
    ].join('\n')

    render(<LessonMarkdown content={md} />)

    const toggleButton = screen.getByRole('button', { name: 'Xem đáp án' })
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false')
    expect(
      screen.queryByText(/MSE là trung bình bình phương sai số/),
    ).not.toBeInTheDocument()

    await user.click(toggleButton)

    expect(toggleButton).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getByText(/MSE là trung bình bình phương sai số/),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ẩn đáp án' }))

    expect(
      screen.getByRole('button', { name: 'Xem đáp án' }),
    ).toHaveAttribute('aria-expanded', 'false')
    expect(
      screen.queryByText(/MSE là trung bình bình phương sai số/),
    ).not.toBeInTheDocument()
  })

  it('gộp cặp khối python và text thành một thẻ ví dụ có nút sao chép và phần Kết quả', async () => {
    const user = userEvent.setup()
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    })

    const md = [
      '## Thực hành với Python',
      '',
      '```python',
      'x = [1, 2, 3]',
      'print(sum(x))',
      '```',
      '',
      '```text',
      '6',
      '```',
    ].join('\n')

    render(<LessonMarkdown content={md} />)

    const cards = screen.getAllByTestId('python-example-card')
    expect(cards).toHaveLength(1)
    expect(screen.getByText('Kết quả')).toBeInTheDocument()
    expect(cards[0].textContent).toContain('print(sum(x))')
    expect(cards[0].textContent).toContain('6')

    await user.click(screen.getByRole('button', { name: 'Sao chép mã Python' }))
    expect(writeTextMock).toHaveBeenCalledWith('x = [1, 2, 3]\nprint(sum(x))')
  })
})
