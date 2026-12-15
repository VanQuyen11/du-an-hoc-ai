import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { YouTubePlayer } from '@/features/videos/YouTubePlayer'
import {
  resetYouTubeIframeApiLoader,
  YOUTUBE_IFRAME_API_SRC,
  YT_PLAYER_STATE,
  type YTPlayer,
  type YTPlayerOptions,
} from '@/features/videos/youtubeApi'
import type { LessonVideoWithDetails } from '@/types/database'

const SAMPLE_VIDEOS: LessonVideoWithDetails[] = [
  {
    lesson_id: 'l1',
    video_id: 'v1',
    role: 'primary',
    score: 0.95,
    reason: 'Giải thích trực quan',
    video: {
      id: 'v1',
      youtube_id: 'dQw4w9WgXcQ',
      title: 'Bài giảng chính',
      channel: 'Kênh học thuật',
      duration_seconds: 620,
      language: 'vi',
      status: 'verified',
      verified_at: '2026-01-01T00:00:00Z',
    },
  },
  {
    lesson_id: 'l1',
    video_id: 'v2',
    role: 'supplementary',
    score: 0.8,
    reason: 'Ví dụ mở rộng',
    video: {
      id: 'v2',
      youtube_id: 'abcDEF12345',
      title: 'Bài giảng bổ sung',
      channel: 'Kênh thực hành',
      duration_seconds: 300,
      language: 'en',
      status: 'verified',
      verified_at: '2026-01-01T00:00:00Z',
    },
  },
]

describe('YouTubePlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetYouTubeIframeApiLoader()
    delete window.YT
    delete window.onYouTubeIframeAPIReady
    document
      .querySelectorAll(`script[src="${YOUTUBE_IFRAME_API_SRC}"]`)
      .forEach((node) => node.remove())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('không render gì khi bài học không có video', () => {
    const { container } = render(<YouTubePlayer videos={[]} />)
    expect(container.firstChild).toBeNull()
  })

  it('chỉ tải YouTube IFrame API một lần sau khi nhấn phát, dùng youtube-nocookie.com và không autoplay', async () => {
    const capturedOptions: YTPlayerOptions[] = []
    const destroySpy = vi.fn()

    render(
      <YouTubePlayer
        videos={SAMPLE_VIDEOS}
        initialSeconds={45}
      />,
    )

    expect(
      document.querySelectorAll(`script[src="${YOUTUBE_IFRAME_API_SRC}"]`),
    ).toHaveLength(0)
    expect(screen.getByRole('img', { name: 'Bài giảng chính' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng chính' }))

    const scripts = document.querySelectorAll(`script[src="${YOUTUBE_IFRAME_API_SRC}"]`)
    expect(scripts).toHaveLength(1)

    window.YT = {
      Player: class MockPlayer implements YTPlayer {
        constructor(_el: HTMLElement | string, options: YTPlayerOptions) {
          capturedOptions.push(options)
          options.events?.onReady?.({ target: this })
        }
        destroy = destroySpy
        getCurrentTime = () => 45
        getPlayerState = () => YT_PLAYER_STATE.CUED
        seekTo = vi.fn()
      },
    }

    await act(async () => {
      window.onYouTubeIframeAPIReady?.()
      await Promise.resolve()
    })

    expect(capturedOptions).toHaveLength(1)
    expect(capturedOptions[0].host).toBe('https://www.youtube-nocookie.com')
    expect(capturedOptions[0].videoId).toBe('dQw4w9WgXcQ')
    expect(capturedOptions[0].playerVars?.autoplay).toBe(0)
    expect(capturedOptions[0].playerVars?.start).toBe(45)

    fireEvent.click(screen.getByRole('button', { name: /Bổ sung 1/ }))
    expect(screen.getByRole('img', { name: 'Bài giảng bổ sung' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng bổ sung' }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(
      document.querySelectorAll(`script[src="${YOUTUBE_IFRAME_API_SRC}"]`),
    ).toHaveLength(1)
    expect(capturedOptions).toHaveLength(2)
    expect(capturedOptions[1].videoId).toBe('abcDEF12345')
    expect(capturedOptions[1].playerVars?.autoplay).toBe(0)
    expect(destroySpy).toHaveBeenCalled()
  })

  it('lưu vị trí phát tối đa mỗi 15 giây khi đang phát và lưu khi tạm dừng', async () => {
    const onSavePosition = vi.fn()
    let currentTime = 0
    let activeOptions: YTPlayerOptions | null = null
    const mockPlayer: YTPlayer = {
      destroy: vi.fn(),
      getCurrentTime: () => currentTime,
      getPlayerState: () => YT_PLAYER_STATE.PLAYING,
      seekTo: vi.fn(),
    }

    window.YT = {
      Player: vi.fn((_el: HTMLElement | string, options: YTPlayerOptions) => {
        activeOptions = options
        options.events?.onReady?.({ target: mockPlayer })
        return mockPlayer
      }) as unknown as new (el: HTMLElement | string, options: YTPlayerOptions) => YTPlayer,
    }

    render(
      <YouTubePlayer
        videos={[SAMPLE_VIDEOS[0]]}
        initialSeconds={0}
        onSavePosition={onSavePosition}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng chính' }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(activeOptions).not.toBeNull()

    act(() => {
      activeOptions!.events?.onStateChange?.({
        target: mockPlayer,
        data: YT_PLAYER_STATE.PLAYING,
      })
    })

    currentTime = 10
    act(() => {
      vi.advanceTimersByTime(14_000)
    })
    expect(onSavePosition).not.toHaveBeenCalled()

    currentTime = 15
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(onSavePosition).toHaveBeenCalledTimes(1)
    expect(onSavePosition).toHaveBeenLastCalledWith(15)

    currentTime = 29
    act(() => {
      vi.advanceTimersByTime(14_000)
    })
    expect(onSavePosition).toHaveBeenCalledTimes(1)

    currentTime = 30
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(onSavePosition).toHaveBeenCalledTimes(2)
    expect(onSavePosition).toHaveBeenLastCalledWith(30)

    currentTime = 37
    act(() => {
      activeOptions!.events?.onStateChange?.({
        target: mockPlayer,
        data: YT_PLAYER_STATE.PAUSED,
      })
    })
    expect(onSavePosition).toHaveBeenCalledTimes(3)
    expect(onSavePosition).toHaveBeenLastCalledWith(37)
  })

  it('hiển thị thông báo rõ ràng và liên kết YouTube khi video không cho phép nhúng', async () => {
    let activeOptions: YTPlayerOptions | null = null
    const mockPlayer: YTPlayer = {
      destroy: vi.fn(),
      getCurrentTime: () => 0,
      getPlayerState: () => YT_PLAYER_STATE.UNSTARTED,
      seekTo: vi.fn(),
    }

    window.YT = {
      Player: vi.fn((_el: HTMLElement | string, options: YTPlayerOptions) => {
        activeOptions = options
        return mockPlayer
      }) as unknown as new (el: HTMLElement | string, options: YTPlayerOptions) => YTPlayer,
    }

    render(<YouTubePlayer videos={[SAMPLE_VIDEOS[0]]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng chính' }))
    await act(async () => {
      await Promise.resolve()
    })

    act(() => {
      activeOptions!.events?.onError?.({
        target: mockPlayer,
        data: 150,
      })
    })

    expect(
      screen.getByText('Video này hiện không thể phát trực tiếp'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/tắt quyền phát nhúng/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /Mở video trên YouTube/i }),
    ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  })
})
