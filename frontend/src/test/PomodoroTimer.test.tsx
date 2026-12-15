import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { FocusModeProvider } from '@/features/learning/FocusModeContext'
import { PomodoroTimer } from '@/features/learning/PomodoroTimer'

describe('PomodoroTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('chuyển từ phiên Tập trung sang Nghỉ ngắn khi hết giờ và giữ âm báo tắt mặc định', () => {
    render(
      <FocusModeProvider
        initialFocusMinutes={25}
        initialBreakMinutes={5}
        initialRemainingSeconds={3}
      >
        <PomodoroTimer />
      </FocusModeProvider>,
    )

    expect(screen.getByText('Tập trung')).toBeInTheDocument()
    expect(screen.getByTestId('pomodoro-time')).toHaveTextContent('00:03')
    expect(
      screen.getByRole('button', { name: 'Bật âm báo khi hết phiên' }),
    ).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(
      screen.getByRole('button', { name: 'Bắt đầu đồng hồ Pomodoro' }),
    )

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.getByTestId('pomodoro-time')).toHaveTextContent('00:01')
    expect(screen.getByText('Tập trung')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.getByText('Nghỉ ngắn')).toBeInTheDocument()
    expect(screen.getByTestId('pomodoro-time')).toHaveTextContent('05:00')
    expect(screen.getByRole('status')).toHaveTextContent(
      /Hết phiên tập trung — chuyển sang nghỉ ngắn 5 phút/i,
    )
    expect(screen.getByText('(1 phiên)')).toBeInTheDocument()
  })

  it('cho phép tạm dừng và đặt lại thời lượng phiên hiện tại', () => {
    render(
      <FocusModeProvider initialFocusMinutes={25} initialBreakMinutes={5}>
        <PomodoroTimer />
      </FocusModeProvider>,
    )

    expect(screen.getByTestId('pomodoro-time')).toHaveTextContent('25:00')

    fireEvent.click(
      screen.getByRole('button', { name: 'Bắt đầu đồng hồ Pomodoro' }),
    )
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByTestId('pomodoro-time')).toHaveTextContent('24:55')

    fireEvent.click(
      screen.getByRole('button', { name: 'Tạm dừng đồng hồ Pomodoro' }),
    )
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByTestId('pomodoro-time')).toHaveTextContent('24:55')

    fireEvent.click(
      screen.getByRole('button', { name: 'Đặt lại đồng hồ Pomodoro' }),
    )
    expect(screen.getByTestId('pomodoro-time')).toHaveTextContent('25:00')
  })
})
