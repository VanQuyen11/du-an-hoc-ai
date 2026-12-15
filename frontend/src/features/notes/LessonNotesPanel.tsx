import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Clock,
  Download,
  Eye,
  Loader2,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LessonMarkdown } from '@/features/learning/LessonMarkdown'
import {
  buildLessonNotesMarkdown,
  clearNoteDraft,
  NOTE_AUTOSAVE_DEBOUNCE_MS,
  readNoteDraft,
  writeNoteDraft,
} from '@/features/notes/noteDraft'
import {
  useCreateNote,
  useDeleteNote,
  useLessonNotes,
  useUpdateNote,
} from '@/services/notes'
import { cn, formatDateTime, formatTimestamp } from '@/lib/utils'
import type { NoteRow } from '@/types/database'

type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'recovered'

interface LessonNotesPanelProps {
  lessonId: string
  lessonTitle: string
  lessonSlug: string
  userId: string
  hasVideo?: boolean
  getCurrentVideoSeconds?: () => number
  onSeekVideo?: (seconds: number) => void
  autosaveDelayMs?: number
}

export function LessonNotesPanel({
  lessonId,
  lessonTitle,
  lessonSlug,
  userId,
  hasVideo = false,
  getCurrentVideoSeconds,
  onSeekVideo,
  autosaveDelayMs = NOTE_AUTOSAVE_DEBOUNCE_MS,
}: LessonNotesPanelProps) {
  const notesQuery = useLessonNotes(userId, lessonId, Boolean(userId))
  const createMutation = useCreateNote(userId, lessonId)
  const updateMutation = useUpdateNote(userId, lessonId)
  const deleteMutation = useDeleteNote(userId, lessonId)

  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [videoSeconds, setVideoSeconds] = useState<number | null>(null)
  const [bodyMd, setBodyMd] = useState('')
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')

  const hydratedLessonRef = useRef<string | null>(null)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeNoteIdRef = useRef<string | null>(null)
  const videoSecondsRef = useRef<number | null>(null)
  const bodyMdRef = useRef<string>('')
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  activeNoteIdRef.current = activeNoteId
  videoSecondsRef.current = videoSeconds
  bodyMdRef.current = bodyMd

  const notes = useMemo(() => notesQuery.data ?? [], [notesQuery.data])

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    clearDebounceTimer()
    hydratedLessonRef.current = null
    setMode('edit')
    setActiveNoteId(null)
    setVideoSeconds(null)
    setBodyMd('')
    setSaveStatus('idle')
  }, [clearDebounceTimer, lessonId, userId])

  useEffect(() => {
    return () => {
      clearDebounceTimer()
    }
  }, [clearDebounceTimer])

  useEffect(() => {
    if (notesQuery.isLoading || hydratedLessonRef.current === `${userId}:${lessonId}`) {
      return
    }
    hydratedLessonRef.current = `${userId}:${lessonId}`

    const draft = readNoteDraft(userId, lessonId)
    if (draft) {
      setActiveNoteId(draft.noteId)
      setVideoSeconds(draft.videoSeconds)
      setBodyMd(draft.bodyMd)
      setSaveStatus('recovered')
      return
    }

    if (notes.length > 0) {
      const latest = notes[0]
      setActiveNoteId(latest.id)
      setVideoSeconds(latest.video_seconds)
      setBodyMd(latest.body_md)
      setSaveStatus('saved')
    }
  }, [lessonId, notes, notesQuery.isLoading, userId])

  const persistNote = useCallback(
    async (
      targetNoteId: string | null,
      targetBody: string,
      targetSeconds: number | null,
    ) => {
      const effectiveNoteId = targetNoteId ?? activeNoteIdRef.current
      if (!effectiveNoteId && targetBody.trim().length === 0) {
        clearNoteDraft(userId, lessonId)
        setSaveStatus('idle')
        return
      }

      setSaveStatus('saving')
      try {
        let saved: NoteRow
        if (effectiveNoteId) {
          saved = await updateMutation.mutateAsync({
            id: effectiveNoteId,
            bodyMd: targetBody,
            videoSeconds: targetSeconds,
          })
        } else {
          saved = await createMutation.mutateAsync({
            userId,
            lessonId,
            videoSeconds: targetSeconds,
            bodyMd: targetBody,
          })
          activeNoteIdRef.current = saved.id
          setActiveNoteId(saved.id)
        }

        const isLatestInput =
          bodyMdRef.current === targetBody &&
          videoSecondsRef.current === targetSeconds

        if (isLatestInput) {
          clearNoteDraft(userId, lessonId)
          setSaveStatus('saved')
        }
      } catch {
        writeNoteDraft(userId, lessonId, {
          noteId: activeNoteIdRef.current,
          videoSeconds: videoSecondsRef.current,
          bodyMd: bodyMdRef.current,
          updatedAt: new Date().toISOString(),
        })
        setSaveStatus('error')
      }
    },
    [createMutation, lessonId, updateMutation, userId],
  )

  const scheduleAutosave = useCallback(
    (nextNoteId: string | null, nextBody: string, nextSeconds: number | null) => {
      clearDebounceTimer()
      writeNoteDraft(userId, lessonId, {
        noteId: nextNoteId,
        videoSeconds: nextSeconds,
        bodyMd: nextBody,
        updatedAt: new Date().toISOString(),
      })
      setSaveStatus('pending')
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null
        void persistNote(nextNoteId, nextBody, nextSeconds)
      }, autosaveDelayMs)
    },
    [autosaveDelayMs, clearDebounceTimer, lessonId, persistNote, userId],
  )

  const handleBodyChange = (nextBody: string) => {
    setBodyMd(nextBody)
    scheduleAutosave(activeNoteIdRef.current, nextBody, videoSecondsRef.current)
  }

  const handleRetrySave = () => {
    clearDebounceTimer()
    void persistNote(activeNoteIdRef.current, bodyMdRef.current, videoSecondsRef.current)
  }

  const handleSelectNote = (note: NoteRow) => {
    clearDebounceTimer()
    setActiveNoteId(note.id)
    setVideoSeconds(note.video_seconds)
    setBodyMd(note.body_md)
    setMode('edit')
    setSaveStatus('saved')
  }

  const handleCreateBlankNote = () => {
    clearDebounceTimer()
    setActiveNoteId(null)
    setVideoSeconds(null)
    setBodyMd('')
    setMode('edit')
    setSaveStatus('idle')
    textareaRef.current?.focus()
  }

  const handleTimestampNote = () => {
    clearDebounceTimer()
    const currentSeconds = Math.max(0, Math.floor(getCurrentVideoSeconds?.() ?? 0))
    if (activeNoteIdRef.current !== null || bodyMdRef.current.trim().length > 0) {
      setActiveNoteId(null)
      setBodyMd('')
    }
    setVideoSeconds(currentSeconds)
    setMode('edit')
    setSaveStatus('idle')
    textareaRef.current?.focus()
  }

  const handleDeleteNote = (note: NoteRow) => {
    deleteMutation.mutate(note.id, {
      onSuccess: () => {
        if (activeNoteIdRef.current === note.id) {
          clearDebounceTimer()
          clearNoteDraft(userId, lessonId)
          const remaining = notes.filter((item) => item.id !== note.id)
          if (remaining.length > 0) {
            setActiveNoteId(remaining[0].id)
            setVideoSeconds(remaining[0].video_seconds)
            setBodyMd(remaining[0].body_md)
            setSaveStatus('saved')
          } else {
            setActiveNoteId(null)
            setVideoSeconds(null)
            setBodyMd('')
            setSaveStatus('idle')
          }
        }
        toast.success('Đã xóa ghi chú.')
      },
      onError: () => {
        toast.error('Không thể xóa ghi chú. Vui lòng thử lại.')
      },
    })
  }

  const handleExportMarkdown = () => {
    const exportList: Array<{ video_seconds: number | null; body_md: string }> =
      notes.map((item) =>
        item.id === activeNoteId
          ? { video_seconds: videoSeconds, body_md: bodyMd }
          : { video_seconds: item.video_seconds, body_md: item.body_md },
      )

    if (activeNoteId === null && bodyMd.trim().length > 0) {
      exportList.unshift({ video_seconds: videoSeconds, body_md: bodyMd })
    }

    const nonEmpty = exportList.filter((item) => item.body_md.trim().length > 0)
    if (nonEmpty.length === 0) {
      toast.info('Chưa có nội dung ghi chú để xuất.')
      return
    }

    const markdown = buildLessonNotesMarkdown(lessonTitle, nonEmpty)
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${lessonSlug || 'bai-hoc'}-ghi-chu.md`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    toast.success('Đã xuất ghi chú ra tệp Markdown.')
  }

  if (notesQuery.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  if (notesQuery.isError && saveStatus !== 'recovered' && bodyMd.length === 0) {
    return (
      <ErrorState
        title="Không thể tải ghi chú"
        description="Đã xảy ra lỗi khi đọc ghi chú của bạn cho bài học này."
        onRetry={() => void notesQuery.refetch()}
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" variant="outline" size="xs" onClick={handleCreateBlankNote}>
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Ghi chú mới</span>
          </Button>
          {hasVideo ? (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={handleTimestampNote}
            >
              <Clock className="size-3.5" aria-hidden="true" />
              <span>Ghi chú tại thời điểm video</span>
            </Button>
          ) : null}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={handleExportMarkdown}
          aria-label="Xuất ghi chú Markdown"
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span>Xuất .md</span>
        </Button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-border bg-muted p-0.5">
          <button
            type="button"
            onClick={() => setMode('edit')}
            aria-pressed={mode === 'edit'}
            className={cn(
              'inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium transition-colors',
              mode === 'edit'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Pencil className="size-3" aria-hidden="true" />
            <span>Soạn thảo</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            aria-pressed={mode === 'preview'}
            className={cn(
              'inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium transition-colors',
              mode === 'preview'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Eye className="size-3" aria-hidden="true" />
            <span>Xem trước</span>
          </button>
        </div>

        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-1.5 text-[11px]"
        >
          {saveStatus === 'pending' ? (
            <span className="text-muted-foreground">Chưa lưu...</span>
          ) : null}
          {saveStatus === 'saving' ? (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              <span>Đang lưu...</span>
            </span>
          ) : null}
          {saveStatus === 'saved' ? (
            <span className="inline-flex items-center gap-1 text-success">
              <Check className="size-3" aria-hidden="true" />
              <span>Đã lưu</span>
            </span>
          ) : null}
          {saveStatus === 'error' ? (
            <span className="inline-flex items-center gap-1 text-destructive">
              <AlertCircle className="size-3" aria-hidden="true" />
              <span>Lỗi lưu (đã giữ bản nháp)</span>
            </span>
          ) : null}
          {saveStatus === 'recovered' ? (
            <span className="inline-flex items-center gap-1 text-warning">
              <AlertCircle className="size-3" aria-hidden="true" />
              <span>Đã khôi phục bản nháp</span>
            </span>
          ) : null}
        </div>
      </div>

      {saveStatus === 'error' || saveStatus === 'recovered' ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/50 px-2.5 py-2 text-xs">
          <span className="text-muted-foreground">
            {saveStatus === 'error'
              ? 'Không thể đồng bộ lên máy chủ. Nội dung vẫn được giữ an toàn trên trình duyệt.'
              : 'Đã khôi phục bản nháp chưa lưu từ lần trước.'}
          </span>
          <Button type="button" variant="outline" size="xs" onClick={handleRetrySave}>
            Lưu lại
          </Button>
        </div>
      ) : null}

      {videoSeconds !== null ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs">
          <button
            type="button"
            onClick={() => onSeekVideo?.(videoSeconds)}
            className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
          >
            <Clock className="size-3.5" aria-hidden="true" />
            <span>Mốc video: {formatTimestamp(videoSeconds)}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setVideoSeconds(null)
              if (bodyMdRef.current.trim().length > 0 || activeNoteIdRef.current) {
                scheduleAutosave(activeNoteIdRef.current, bodyMdRef.current, null)
              }
            }}
            className="text-[11px] text-muted-foreground hover:text-foreground"
          >
            Bỏ mốc
          </button>
        </div>
      ) : null}

      {mode === 'edit' ? (
        <textarea
          ref={textareaRef}
          aria-label="Nội dung ghi chú Markdown"
          rows={8}
          value={bodyMd}
          onChange={(event) => handleBodyChange(event.target.value)}
          placeholder="Viết ghi chú bằng Markdown (hỗ trợ công thức $...$ và khối mã)..."
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
        />
      ) : bodyMd.trim().length > 0 ? (
        <div className="min-h-40 rounded-md border border-border bg-background p-3">
          <LessonMarkdown content={bodyMd} className="text-sm" />
        </div>
      ) : (
        <EmptyState
          compact
          icon={StickyNote}
          title="Chưa có nội dung xem trước"
          description="Chuyển sang tab Soạn thảo để nhập ghi chú của bạn."
        />
      )}

      {notes.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-xs font-medium text-muted-foreground">
            Ghi chú đã lưu ({notes.length})
          </p>
          <ul className="space-y-1.5">
            {notes.map((note) => {
              const isSelected = note.id === activeNoteId
              const firstLine =
                note.body_md
                  .split('\n')
                  .map((line) => line.trim())
                  .find((line) => line.length > 0) ?? '(Ghi chú trống)'

              return (
                <li
                  key={note.id}
                  className={cn(
                    'rounded-md border p-2.5 text-xs transition-colors',
                    isSelected
                      ? 'border-primary bg-accent/50'
                      : 'border-border bg-background hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectNote(note)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-medium text-foreground">{firstLine}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatDateTime(note.updated_at)}
                      </p>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {note.video_seconds !== null ? (
                        <button
                          type="button"
                          onClick={() => onSeekVideo?.(note.video_seconds ?? 0)}
                          aria-label={`Tua video tới ${formatTimestamp(note.video_seconds)}`}
                        >
                          <Badge variant="secondary" className="gap-1 px-1.5 py-0 text-[10px]">
                            <Clock className="size-2.5" aria-hidden="true" />
                            {formatTimestamp(note.video_seconds)}
                          </Badge>
                        </button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Xóa ghi chú"
                        disabled={deleteMutation.isPending}
                        onClick={() => handleDeleteNote(note)}
                      >
                        <Trash2 className="size-3 text-muted-foreground hover:text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
