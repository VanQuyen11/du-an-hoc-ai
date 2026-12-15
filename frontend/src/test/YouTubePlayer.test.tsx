import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createRef } from 'react'
import { YouTubePlayer, type YouTubePlayerHandle } from '@/features/videos/YouTubePlayer'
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

  it('chỉ hiển thị tốc độ 0.75–2× do trình phát hỗ trợ và đồng bộ tốc độ thực tế', async () => {
    let options: YTPlayerOptions | undefined
    const player: YTPlayer = {
      destroy: vi.fn(), getCurrentTime: () => 0, getPlayerState: () => YT_PLAYER_STATE.CUED, seekTo: vi.fn(),
      getAvailablePlaybackRates: () => [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5],
      getPlaybackRate: () => 1, setPlaybackRate: vi.fn(),
    }
    window.YT = {
      Player: class {
        constructor(_el: HTMLElement | string, config: YTPlayerOptions) {
          options = config
          config.events?.onReady?.({ target: player })
          return player
        }
      } as new (el: HTMLElement | string, options: YTPlayerOptions) => YTPlayer,
    }
    render(<YouTubePlayer videos={SAMPLE_VIDEOS} />)
    expect(screen.queryByLabelText('Tốc độ phát')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng chính' }))
    await act(async () => { await Promise.resolve() })
    const speed = screen.getByLabelText('Tốc độ phát')
    expect(within(speed).getAllByRole('option').map((option) => option.textContent)).toEqual(['0.75×', '1×', '1.5×', '2×'])
    fireEvent.change(speed, { target: { value: '1.5' } })
    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.5)
    act(() => options?.events?.onPlaybackRateChange?.({ target: player, data: 1.5 }))
    expect(speed).toHaveValue('1.5')
  })

  it('chỉ cho bật tắt phụ đề khi trình phát cung cấp track phụ đề', async () => {
    let options: YTPlayerOptions | undefined
    const track = { languageCode: 'vi', name: 'Tiếng Việt' }
    let tracks: typeof track[] = []
    const player: YTPlayer = {
      destroy: vi.fn(), getCurrentTime: () => 0, getPlayerState: () => YT_PLAYER_STATE.CUED, seekTo: vi.fn(),
      getOption: (_module, option) => option === 'tracklist' ? tracks : {}, setOption: vi.fn(),
    }
    window.YT = {
      Player: class {
        constructor(_el: HTMLElement | string, config: YTPlayerOptions) {
          options = config
          config.events?.onReady?.({ target: player })
          return player
        }
      } as new (el: HTMLElement | string, options: YTPlayerOptions) => YTPlayer,
    }
    render(<YouTubePlayer videos={SAMPLE_VIDEOS} />)
    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng chính' }))
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('button', { name: 'Bật phụ đề' })).not.toBeInTheDocument()
    tracks = [track]
    act(() => options?.events?.onApiChange?.({ target: player }))
    fireEvent.click(screen.getByRole('button', { name: 'Bật phụ đề' }))
    expect(player.setOption).toHaveBeenLastCalledWith('captions', 'track', track)
    expect(screen.getByRole('button', { name: 'Tắt phụ đề' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Tắt phụ đề' }))
    expect(player.setOption).toHaveBeenLastCalledWith('captions', 'track', {})
  })

  it('chuyển video vẫn chỉ giữ tối đa một iframe và tải video bổ sung khi được yêu cầu', async () => {
    const frames: HTMLIFrameElement[] = []
    let maxFrames = 0
    window.YT = {
      Player: class implements YTPlayer {
        frame: HTMLIFrameElement
        constructor(element: HTMLElement | string, options: YTPlayerOptions) {
          this.frame = document.createElement('iframe')
          ;(element as HTMLElement).replaceWith(this.frame)
          frames.push(this.frame)
          maxFrames = Math.max(maxFrames, document.querySelectorAll('iframe').length)
          options.events?.onReady?.({ target: this })
        }
        destroy = () => this.frame.remove()
        getCurrentTime = () => 12
        getPlayerState = () => YT_PLAYER_STATE.CUED
        seekTo = vi.fn()
      },
    }
    const { container } = render(<YouTubePlayer videos={SAMPLE_VIDEOS} />)
    expect(container.querySelectorAll('iframe')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng chính' }))
    await act(async () => { await Promise.resolve() })
    expect(container.querySelectorAll('iframe')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Bổ sung 1/ }))
    expect(frames[0].isConnected).toBe(false)
    expect(container.querySelectorAll('iframe')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng bổ sung' }))
    await act(async () => { await Promise.resolve() })
    expect(container.querySelectorAll('iframe')).toHaveLength(1)
    expect(maxFrames).toBe(1)
  })

  it.each(['unavailable', 'embed-error'])('đề xuất video đã xác minh tiếp theo khi %s', async (failure) => {
    let options: YTPlayerOptions | undefined
    const player: YTPlayer = { destroy: vi.fn(), getCurrentTime: () => 0, getPlayerState: () => -1, seekTo: vi.fn() }
    window.YT = {
      Player: class {
        constructor(_el: HTMLElement | string, config: YTPlayerOptions) { options = config; return player }
      } as new (el: HTMLElement | string, options: YTPlayerOptions) => YTPlayer,
    }
    const videos = SAMPLE_VIDEOS.map((entry, index) => index === 0 && failure === 'unavailable'
      ? { ...entry, video: { ...entry.video!, status: 'unavailable' as const } } : entry)
    render(<YouTubePlayer videos={videos} />)
    if (failure === 'embed-error') {
      fireEvent.click(screen.getByRole('button', { name: 'Phát video: Bài giảng chính' }))
      await act(async () => { await Promise.resolve() })
      act(() => options?.events?.onError?.({ target: player, data: 150 }))
    }
    expect(screen.getByRole('link', { name: 'Mở video trên YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    fireEvent.click(screen.getByRole('button', { name: /Xem video đã xác minh tiếp theo/ }))
    expect(screen.getByRole('button', { name: 'Phát video: Bài giảng bổ sung' })).toBeInTheDocument()
    expect(screen.queryByText('Video này hiện không thể phát trực tiếp')).not.toBeInTheDocument()
  })

  it('không đề xuất video chưa xác minh khi video chính không khả dụng', () => {
    const videos = SAMPLE_VIDEOS.map((entry, index) => ({ ...entry, video: { ...entry.video!, status: index === 0 ? 'unavailable' as const : 'unverified' as const } }))
    render(<YouTubePlayer videos={videos} />)
    expect(screen.queryByRole('button', { name: /Xem video đã xác minh tiếp theo/ })).not.toBeInTheDocument()
  })

  it('tua tới mốc ghi chú trước khi tải iframe và trả vị trí hiện tại', async () => {
    const ref = createRef<YouTubePlayerHandle>()
    let options: YTPlayerOptions | undefined
    const player: YTPlayer = { destroy: vi.fn(), getCurrentTime: () => 135, getPlayerState: () => -1, seekTo: vi.fn() }
    window.YT = {
      Player: class {
        constructor(_el: HTMLElement | string, config: YTPlayerOptions) {
          options = config
          config.events?.onReady?.({ target: player })
          return player
        }
      } as new (el: HTMLElement | string, options: YTPlayerOptions) => YTPlayer,
    }
    render(<YouTubePlayer ref={ref} videos={SAMPLE_VIDEOS} />)
    act(() => ref.current?.seekTo(135))
    await act(async () => { await Promise.resolve() })
    expect(options?.playerVars?.start).toBe(135)
    expect(player.seekTo).toHaveBeenCalledWith(135, true)
    expect(ref.current?.getCurrentTime()).toBe(135)
  })
})
