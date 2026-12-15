import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LazyYouTubeEmbed } from '@/features/videos/LazyYouTubeEmbed'
import { LessonMarkdown } from '@/features/learning/LessonMarkdown'

describe('LazyYouTubeEmbed', () => {
  it('không render gì khi bài học không có video', () => {
    const { container } = render(<LazyYouTubeEmbed videos={[]} />)
    expect(container.firstChild).toBeNull()
  })

  it('chỉ tải iframe youtube-nocookie.com sau khi người dùng nhấn phát', async () => {
    const user = userEvent.setup()
    const onPlay = vi.fn()

    const { container } = render(
      <LazyYouTubeEmbed
        onPlay={onPlay}
        videos={[
          {
            lesson_id: 'l1',
            video_id: 'v1',
            role: 'primary',
            score: 0.95,
            reason: 'Giải thích trực quan',
            video: {
              id: 'v1',
              youtube_id: 'dQw4w9WgXcQ',
              title: 'Bài giảng minh họa',
              channel: 'Kênh học thuật',
              duration_seconds: 620,
              language: 'vi',
              status: 'verified',
              verified_at: '2026-01-01T00:00:00Z',
            },
          },
        ]}
      />,
    )

    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('img', { name: 'Bài giảng minh họa' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Phát video: Bài giảng minh họa' }))

    const iframe = container.querySelector('iframe')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('src')).toContain(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )
    expect(onPlay).toHaveBeenCalledTimes(1)
  })
})

describe('LessonMarkdown', () => {
  it('không thực thi hoặc chèn HTML thô từ Markdown', () => {
    const { container } = render(
      <LessonMarkdown
        content={'## Tổng quan\n\n<script>window.__xss=1</script><img src=x onerror=alert(1) />'}
      />,
    )

    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Tổng quan', level: 2 })).toHaveAttribute(
      'id',
      'tong-quan',
    )
  })
})
