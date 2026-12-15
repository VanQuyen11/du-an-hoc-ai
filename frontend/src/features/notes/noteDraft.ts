import { formatTimestamp } from '@/lib/utils'

export const NOTE_AUTOSAVE_DEBOUNCE_MS = 800

export interface NoteDraft {
  noteId: string | null
  videoSeconds: number | null
  bodyMd: string
  updatedAt: string
}

export function buildLessonNotesMarkdown(
  lessonTitle: string,
  notes: Array<{ video_seconds: number | null; body_md: string }>,
): string {
  const sections = notes
    .filter((item) => item.body_md.trim().length > 0)
    .map((item) => {
      const heading =
        item.video_seconds !== null
          ? `## [${formatTimestamp(item.video_seconds)}] Ghi chú tại thời điểm video`
          : '## Ghi chú bài học'
      return `${heading}\n\n${item.body_md.trim()}`
    })

  return `# Ghi chú: ${lessonTitle}\n\n${sections.join('\n\n---\n\n')}\n`
}

export function getNoteDraftKey(userId: string, lessonId: string): string {
  return `ai-study-hub:note-draft:${userId}:${lessonId}`
}

export function readNoteDraft(userId: string, lessonId: string): NoteDraft | null {
  if (typeof window === 'undefined') {
    return null
  }
  try {
    const raw = window.localStorage.getItem(getNoteDraftKey(userId, lessonId))
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as Partial<NoteDraft>
    if (typeof parsed.bodyMd !== 'string') {
      return null
    }
    return {
      noteId: typeof parsed.noteId === 'string' ? parsed.noteId : null,
      videoSeconds:
        typeof parsed.videoSeconds === 'number' && Number.isFinite(parsed.videoSeconds)
          ? Math.max(0, Math.floor(parsed.videoSeconds))
          : null,
      bodyMd: parsed.bodyMd,
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function writeNoteDraft(
  userId: string,
  lessonId: string,
  draft: NoteDraft,
): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(
      getNoteDraftKey(userId, lessonId),
      JSON.stringify(draft),
    )
  } catch {
    return
  }
}

export function clearNoteDraft(userId: string, lessonId: string): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.removeItem(getNoteDraftKey(userId, lessonId))
  } catch {
    return
  }
}
