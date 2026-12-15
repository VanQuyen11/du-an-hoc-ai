import { useEffect, useState } from 'react'
import { AlertTriangle, ExternalLink, Play } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn, formatSeconds } from '@/lib/utils'
import type { LessonVideoWithDetails } from '@/types/database'

interface LazyYouTubeEmbedProps {
  videos: LessonVideoWithDetails[]
  onPlay?: () => void
}

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,20}$/

export function LazyYouTubeEmbed({ videos, onPlay }: LazyYouTubeEmbedProps) {
  const validVideos = videos.filter(
    (item): item is LessonVideoWithDetails & { video: NonNullable<LessonVideoWithDetails['video']> } =>
      item.video !== null && YOUTUBE_ID_PATTERN.test(item.video.youtube_id),
  )

  const [selectedIndex, setSelectedIndex] = useState(0)
  const [isLoaded, setIsLoaded] = useState(false)

  const activeEntry = validVideos[selectedIndex] ?? validVideos[0]
  const activeVideoId = activeEntry?.video.id ?? ''

  useEffect(() => {
    setSelectedIndex(0)
    setIsLoaded(false)
  }, [videos])

  useEffect(() => {
    setIsLoaded(false)
  }, [activeVideoId])

  if (!activeEntry) {
    return null
  }

  const { video, role, reason } = activeEntry
  const youtubeWatchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.youtube_id)}`
  const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.youtube_id)}?autoplay=1&rel=0`
  const thumbnailUrl = `https://i.ytimg.com/vi/${encodeURIComponent(video.youtube_id)}/hqdefault.jpg`
  const durationLabel = formatSeconds(video.duration_seconds)

  const handleActivate = () => {
    setIsLoaded(true)
    onPlay?.()
  }

  return (
    <section
      aria-label="Video hướng dẫn"
      className="space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={role === 'primary' ? 'default' : 'secondary'}>
              {role === 'primary' ? 'Video chính' : 'Video bổ sung'}
            </Badge>
            {video.status === 'unverified' ? (
              <Badge variant="outline">Chưa xác minh</Badge>
            ) : null}
            {durationLabel ? (
              <span className="text-xs text-muted-foreground">{durationLabel}</span>
            ) : null}
          </div>
          <h2 className="text-sm font-semibold text-foreground sm:text-base">
            {video.title}
          </h2>
          {video.channel ? (
            <p className="text-xs text-muted-foreground">Kênh: {video.channel}</p>
          ) : null}
        </div>

        <Button variant="outline" size="xs" asChild>
          <a href={youtubeWatchUrl} target="_blank" rel="noopener noreferrer">
            <span>Mở trên YouTube</span>
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </Button>
      </div>

      {video.status === 'unavailable' ? (
        <div
          role="status"
          className="flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-muted/40 px-4 py-10 text-center"
        >
          <AlertTriangle
            className="mb-2 size-6 text-warning"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-foreground">
            Video này hiện không thể phát trực tiếp
          </p>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            Video có thể đã bị gỡ hoặc bị tắt quyền nhúng. Bạn có thể thử mở liên kết gốc
            trên YouTube.
          </p>
          <Button variant="outline" size="sm" asChild className="mt-4">
            <a href={youtubeWatchUrl} target="_blank" rel="noopener noreferrer">
              Mở liên kết gốc
            </a>
          </Button>
        </div>
      ) : (
        <div className="relative aspect-video w-full overflow-hidden rounded-md border border-border bg-muted">
          {isLoaded ? (
            <iframe
              src={embedUrl}
              title={video.title}
              className="size-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <button
              type="button"
              onClick={handleActivate}
              aria-label={`Phát video: ${video.title}`}
              className="group relative flex size-full items-center justify-center bg-muted text-left"
            >
              <img
                src={thumbnailUrl}
                alt={video.title}
                loading="lazy"
                className="size-full object-cover"
              />
              <span className="absolute inset-0 bg-black/35 transition-colors group-hover:bg-black/45" />
              <span className="relative z-10 flex items-center gap-2.5 rounded-full bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-sm transition-transform group-hover:scale-105">
                <Play className="size-4 fill-current text-primary" aria-hidden="true" />
                <span>Phát video</span>
              </span>
            </button>
          )}
        </div>
      )}

      {reason ? (
        <p className="text-xs text-muted-foreground">Lý do đề xuất: {reason}</p>
      ) : null}

      {validVideos.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
          {validVideos.map((entry, idx) => {
            const supplementaryOrder = validVideos
              .slice(0, idx + 1)
              .filter((item) => item.role === 'supplementary').length
            return (
              <button
                key={entry.video.id}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-pressed={idx === selectedIndex}
                className={cn(
                  'max-w-full truncate rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                  idx === selectedIndex
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground',
                )}
              >
                {entry.role === 'primary'
                  ? 'Chính: '
                  : `Bổ sung ${supplementaryOrder}: `}
                {entry.video.title}
              </button>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}
