import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { AlertTriangle, ExternalLink, Play } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn, formatSeconds, formatTimestamp } from '@/lib/utils'
import {
  loadYouTubeIframeApi,
  YT_PLAYER_STATE,
  type YTPlayer,
} from '@/features/videos/youtubeApi'
import type { LessonVideoWithDetails } from '@/types/database'
import { VideoReportForm } from './VideoReportForm'

export const VIDEO_SAVE_INTERVAL_MS = 15_000

export interface YouTubePlayerHandle {
  getCurrentTime: () => number
  seekTo: (seconds: number) => void
}

interface YouTubePlayerProps {
  videos: LessonVideoWithDetails[]
  initialSeconds?: number
  onPlay?: () => void
  onSavePosition?: (seconds: number) => void
}

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,20}$/

function getYouTubeErrorMessage(code: number | null): string {
  switch (code) {
    case 100:
      return 'Video này không còn tồn tại hoặc đã bị chủ sở hữu đặt ở chế độ riêng tư.'
    case 101:
    case 150:
      return 'Chủ sở hữu video đã tắt quyền phát nhúng bên ngoài YouTube.'
    case 2:
      return 'Mã định danh video không hợp lệ.'
    case 5:
      return 'Trình duyệt không thể phát video này bằng trình phát nhúng.'
    default:
      return 'Video hiện không thể phát trực tiếp trong bài học. Bạn có thể mở liên kết gốc trên YouTube.'
  }
}

export const YouTubePlayer = forwardRef<YouTubePlayerHandle, YouTubePlayerProps>(
  function YouTubePlayer(
    { videos, initialSeconds = 0, onPlay, onSavePosition },
    ref,
  ) {
    const validVideos = useMemo(
      () =>
        videos.filter(
          (
            item,
          ): item is LessonVideoWithDetails & {
            video: NonNullable<LessonVideoWithDetails['video']>
          } => item.video !== null && YOUTUBE_ID_PATTERN.test(item.video.youtube_id),
        ),
      [videos],
    )

    const [selectedIndex, setSelectedIndex] = useState(0)
    const [isLoaded, setIsLoaded] = useState(false)
    const [playerError, setPlayerError] = useState<string | null>(null)
    const [playbackRates, setPlaybackRates] = useState<number[]>([])
    const [playbackRate, setPlaybackRate] = useState(1)
    const [captionTrack, setCaptionTrack] = useState<Record<string, unknown> | null>(null)
    const [captionsEnabled, setCaptionsEnabled] = useState(false)

    const containerRef = useRef<HTMLDivElement | null>(null)
    const playerRef = useRef<YTPlayer | null>(null)
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const lastPeriodicSaveAtRef = useRef<number>(0)
    const lastSavedSecondRef = useRef<number>(Math.max(0, Math.floor(initialSeconds)))
    const latestSecondRef = useRef<number>(Math.max(0, Math.floor(initialSeconds)))
    const initialSecondsRef = useRef<number>(Math.max(0, Math.floor(initialSeconds)))
    const pendingStartSecondsRef = useRef<number | null>(null)
    const isPlayerActiveRef = useRef<boolean>(false)
    const onSavePositionRef = useRef(onSavePosition)
    const onPlayRef = useRef(onPlay)

    onSavePositionRef.current = onSavePosition
    onPlayRef.current = onPlay
    initialSecondsRef.current = Math.max(0, Math.floor(initialSeconds))

    const activeEntry = validVideos[selectedIndex] ?? validVideos[0]
    const activeVideoId = activeEntry?.video.id ?? ''
    const activeYoutubeId = activeEntry?.video.youtube_id ?? ''
    const isPrimarySelected = activeEntry?.role === 'primary' || selectedIndex === 0

    const syncPlayerControls = useCallback((player: YTPlayer) => {
      setPlaybackRates(player.getAvailablePlaybackRates?.().filter((rate) => rate >= 0.75 && rate <= 2) ?? [])
      setPlaybackRate(player.getPlaybackRate?.() ?? 1)
      const tracks = player.getOption?.('captions', 'tracklist')
      const track = player.getOption?.('captions', 'track')
      if (Array.isArray(tracks) && tracks.length > 0 && player.setOption) {
        setCaptionTrack(tracks[0] as Record<string, unknown>)
        setCaptionsEnabled(Boolean(track && typeof track === 'object' && Object.keys(track).length > 0))
      } else {
        setCaptionTrack(null)
        setCaptionsEnabled(false)
      }
    }, [])

    const clearSaveInterval = useCallback(() => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }, [])

    const readPlayerSeconds = useCallback((): number => {
      if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
        const raw = playerRef.current.getCurrentTime()
        if (Number.isFinite(raw) && raw >= 0) {
          const floored = Math.floor(raw)
          latestSecondRef.current = floored
          return floored
        }
      }
      return latestSecondRef.current
    }, [])

    const flushSavePosition = useCallback(
      (force = false) => {
        if (!isPlayerActiveRef.current || !onSavePositionRef.current) {
          return
        }
        const seconds = readPlayerSeconds()
        if (!force && seconds === lastSavedSecondRef.current) {
          return
        }
        lastSavedSecondRef.current = seconds
        lastPeriodicSaveAtRef.current = Date.now()
        onSavePositionRef.current(seconds)
      },
      [readPlayerSeconds],
    )

    const startPeriodicSave = useCallback(() => {
      if (intervalRef.current !== null) {
        return
      }
      lastPeriodicSaveAtRef.current = Date.now()
      intervalRef.current = setInterval(() => {
        const now = Date.now()
        if (now - lastPeriodicSaveAtRef.current < VIDEO_SAVE_INTERVAL_MS) {
          return
        }
        flushSavePosition(false)
      }, VIDEO_SAVE_INTERVAL_MS)
    }, [flushSavePosition])

    useEffect(() => {
      const normalized = Math.max(0, Math.floor(initialSeconds))
      if (!isPlayerActiveRef.current) {
        lastSavedSecondRef.current = normalized
        latestSecondRef.current = normalized
      }
    }, [initialSeconds])

    useEffect(() => {
      setSelectedIndex(0)
      setIsLoaded(false)
      setPlayerError(null)
      setPlaybackRates([])
      setCaptionTrack(null)
      pendingStartSecondsRef.current = null
    }, [videos])

    useImperativeHandle(
      ref,
      () => ({
        getCurrentTime: () => readPlayerSeconds(),
        seekTo: (seconds: number) => {
          const safeSeconds = Math.max(0, Math.floor(seconds))
          latestSecondRef.current = safeSeconds
          if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
            playerRef.current.seekTo(safeSeconds, true)
            return
          }
          pendingStartSecondsRef.current = safeSeconds
          setPlayerError(null)
          setIsLoaded(true)
          onPlayRef.current?.()
        },
      }),
      [readPlayerSeconds],
    )

    useEffect(() => {
      if (!isLoaded || !activeYoutubeId || activeEntry?.video.status === 'unavailable') {
        return
      }

      let cancelled = false
      const pendingStart = pendingStartSecondsRef.current
      const startSeconds =
        pendingStart !== null
          ? pendingStart
          : isPrimarySelected
            ? initialSecondsRef.current
            : 0
      pendingStartSecondsRef.current = null

      void loadYouTubeIframeApi()
        .then((YT) => {
          if (cancelled || !containerRef.current) {
            return
          }

          containerRef.current.innerHTML = ''
          const mountNode = document.createElement('div')
          mountNode.className = 'size-full'
          containerRef.current.appendChild(mountNode)

          const player = new YT.Player(mountNode, {
            host: 'https://www.youtube-nocookie.com',
            videoId: activeYoutubeId,
            width: '100%',
            height: '100%',
            playerVars: {
              autoplay: 0,
              rel: 0,
              modestbranding: 1,
              cc_load_policy: 1,
              ...(startSeconds > 0 ? { start: startSeconds } : {}),
            },
            events: {
              onReady: (event) => {
                if (cancelled) {
                  return
                }
                isPlayerActiveRef.current = true
                syncPlayerControls(event.target)
                if (startSeconds > 0) {
                  latestSecondRef.current = startSeconds
                  if (pendingStart !== null && typeof event.target.seekTo === 'function') {
                    event.target.seekTo(startSeconds, true)
                  }
                }
              },
              onStateChange: (event) => {
                if (cancelled) {
                  return
                }
                isPlayerActiveRef.current = true
                if (event.data === YT_PLAYER_STATE.PLAYING) {
                  syncPlayerControls(event.target)
                  onPlayRef.current?.()
                  startPeriodicSave()
                } else if (
                  event.data === YT_PLAYER_STATE.PAUSED ||
                  event.data === YT_PLAYER_STATE.ENDED
                ) {
                  clearSaveInterval()
                  flushSavePosition(false)
                }
              },
              onError: (event) => {
                if (cancelled) {
                  return
                }
                clearSaveInterval()
                setPlayerError(getYouTubeErrorMessage(event.data))
              },
              onApiChange: (event) => {
                if (!cancelled) syncPlayerControls(event.target)
              },
              onPlaybackRateChange: (event) => {
                if (!cancelled) setPlaybackRate(event.data)
              },
            },
          })

          playerRef.current = player
        })
        .catch(() => {
          if (!cancelled) {
            setPlayerError(
              'Không thể tải trình phát YouTube. Vui lòng kiểm tra kết nối hoặc mở video trực tiếp trên YouTube.',
            )
          }
        })

      return () => {
        cancelled = true
        clearSaveInterval()
        flushSavePosition(false)
        isPlayerActiveRef.current = false
        if (playerRef.current) {
          try {
            playerRef.current.destroy()
          } catch {
            playerRef.current = null
          }
          playerRef.current = null
        }
      }
    }, [
      activeEntry?.video.status,
      activeVideoId,
      activeYoutubeId,
      clearSaveInterval,
      flushSavePosition,
      isLoaded,
      isPrimarySelected,
      startPeriodicSave,
      syncPlayerControls,
    ])

    useEffect(() => {
      const handlePageLeave = () => {
        flushSavePosition(false)
      }
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          flushSavePosition(false)
        }
      }
      window.addEventListener('pagehide', handlePageLeave)
      document.addEventListener('visibilitychange', handleVisibilityChange)
      return () => {
        window.removeEventListener('pagehide', handlePageLeave)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }, [flushSavePosition])

    if (!activeEntry) {
      return null
    }

    const { video, role, reason } = activeEntry
    const youtubeWatchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.youtube_id)}`
    const thumbnailUrl = `https://i.ytimg.com/vi/${encodeURIComponent(video.youtube_id)}/hqdefault.jpg`
    const durationLabel = formatSeconds(video.duration_seconds)
    const resumeSeconds = isPrimarySelected ? Math.max(0, Math.floor(initialSeconds)) : 0
    const unavailableMessage =
      video.status === 'unavailable'
        ? 'Video có thể đã bị gỡ hoặc bị tắt quyền nhúng. Bạn có thể mở liên kết gốc trên YouTube.'
        : playerError
    const nextVerifiedIndex = validVideos.findIndex((entry, index) => index > selectedIndex && entry.video.status === 'verified')
    const fallbackIndex = nextVerifiedIndex >= 0 ? nextVerifiedIndex : validVideos.findIndex((entry, index) => index !== selectedIndex && entry.video.status === 'verified')

    const handleActivate = () => {
      setPlayerError(null)
      setIsLoaded(true)
      onPlay?.()
    }

    const handleSelectVideo = (idx: number) => {
      if (idx === selectedIndex) {
        return
      }
      flushSavePosition(false)
      setSelectedIndex(idx)
      setIsLoaded(false)
      setPlayerError(null)
      pendingStartSecondsRef.current = null
      setPlaybackRates([])
      setPlaybackRate(1)
      setCaptionTrack(null)
      setCaptionsEnabled(false)
    }

    return (
      <section
        aria-label="Video hướng dẫn"
        className="space-y-3 rounded-lg border border-border bg-card shadow-card p-4"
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
              {resumeSeconds > 0 && !isLoaded ? (
                <Badge variant="outline">
                  Tiếp tục từ {formatTimestamp(resumeSeconds)}
                </Badge>
              ) : null}
            </div>
            <h2 className="text-sm font-semibold text-primary sm:text-base">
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

        {unavailableMessage ? (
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
              {unavailableMessage}
            </p>
            <Button variant="outline" size="sm" asChild className="mt-4">
              <a href={youtubeWatchUrl} target="_blank" rel="noopener noreferrer">
                Mở video trên YouTube
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </Button>
            {fallbackIndex >= 0 && <Button variant="secondary" size="sm" className="mt-2" onClick={() => handleSelectVideo(fallbackIndex)}>
              Xem video đã xác minh tiếp theo: {validVideos[fallbackIndex].video.title}
            </Button>}
          </div>
        ) : (
          <div className="relative aspect-video w-full overflow-hidden rounded-md border border-border bg-muted">
            {isLoaded ? (
              <div
                ref={containerRef}
                data-testid="youtube-player-container"
                aria-label={video.title}
                className="size-full"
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
                  <span>
                    {resumeSeconds > 0
                      ? `Tiếp tục (${formatTimestamp(resumeSeconds)})`
                      : 'Phát video'}
                  </span>
                </span>
              </button>
            )}
          </div>
        )}

        {isLoaded && !unavailableMessage && <div className="flex flex-wrap items-center gap-3">
          {playbackRates.length > 0 && <label className="flex items-center gap-2 text-sm">Tốc độ phát
            <select aria-label="Tốc độ phát" className="rounded-md border bg-background p-1.5" value={playbackRate} onChange={(event) => {
              const rate = Number(event.target.value)
              if (playbackRates.includes(rate)) playerRef.current?.setPlaybackRate?.(rate)
            }}>
              {playbackRates.map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          </label>}
          {captionTrack && <Button type="button" variant="outline" size="sm" aria-pressed={captionsEnabled} onClick={() => {
            playerRef.current?.setOption?.('captions', 'track', captionsEnabled ? {} : captionTrack)
            setCaptionsEnabled(!captionsEnabled)
          }}>{captionsEnabled ? 'Tắt phụ đề' : 'Bật phụ đề'}</Button>}
        </div>}

        <VideoReportForm key={`${activeEntry.lesson_id}:${video.id}`} videoId={video.id} lessonId={activeEntry.lesson_id} />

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
                  onClick={() => handleSelectVideo(idx)}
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
  },
)
