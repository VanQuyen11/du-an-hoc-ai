import { useQuery } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import { withQueryTimeout } from '@/services/queryTimeout'
import type {
  DocumentSummary,
  LessonRow,
  LessonSourceWithDocument,
  LessonVideoWithDetails,
  LessonVideoDetails,
} from '@/types/database'

export const lessonKeys = {
  all: ['lessons'] as const,
  detail: (lessonId: string) => [...lessonKeys.all, 'detail', lessonId] as const,
  extras: (lessonId: string) => [...lessonKeys.all, 'extras', lessonId] as const,
}

export interface LessonExtras {
  videos: LessonVideoWithDetails[]
  sources: LessonSourceWithDocument[]
}

export async function fetchLessonById(lessonId: string): Promise<LessonRow | null> {
  const client = requireSupabaseClient()
  const { data, error } = await withQueryTimeout((signal) =>
    client
      .from('lessons')
      .select('id, module_id, slug, title, summary, objectives, prerequisites, content_md, key_takeaways, estimated_minutes, difficulty, position')
      .eq('id', lessonId)
      .abortSignal(signal)
      .maybeSingle(),
  )

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export function useLessonById(lessonId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: lessonKeys.detail(lessonId ?? ''),
    queryFn: () => fetchLessonById(lessonId ?? ''),
    enabled: Boolean(lessonId) && enabled && isSupabaseConfigured,
    staleTime: 60_000,
  })
}

export async function fetchLessonExtras(lessonId: string): Promise<LessonExtras> {
  const client = requireSupabaseClient()

  const [lessonVideosRes, lessonSourcesRes] = await Promise.all([
    withQueryTimeout((signal) =>
      client.from('lesson_videos').select('lesson_id, video_id, role, score, reason').eq('lesson_id', lessonId).abortSignal(signal),
    ),
    withQueryTimeout((signal) =>
      client
        .from('lesson_sources')
        .select('lesson_id, document_id, page_start, page_end')
        .eq('lesson_id', lessonId)
        .order('page_start', { ascending: true })
        .abortSignal(signal),
    ),
  ])

  if (lessonVideosRes.error) {
    throw new Error(lessonVideosRes.error.message)
  }
  if (lessonSourcesRes.error) {
    throw new Error(lessonSourcesRes.error.message)
  }

  const lessonVideoRows = lessonVideosRes.data ?? []
  const lessonSourceRows = lessonSourcesRes.data ?? []

  const videoIds = lessonVideoRows.map((lv) => lv.video_id)
  const documentIds = lessonSourceRows.map((ls) => ls.document_id)

  const [videosRes, documentsRes] = await Promise.all([
    videoIds.length > 0
      ? withQueryTimeout((signal) =>
          client.from('videos').select('id, youtube_id, title, channel, duration_seconds, status').in('id', videoIds).abortSignal(signal),
        )
      : Promise.resolve({ data: [] as LessonVideoDetails[], error: null }),
    documentIds.length > 0
      ? withQueryTimeout((signal) =>
          client.from('documents').select('id, title, storage_path, shareable').in('id', documentIds).abortSignal(signal),
        )
      : Promise.resolve({ data: [] as DocumentSummary[], error: null }),
  ])

  if (videosRes.error) {
    throw new Error(videosRes.error.message)
  }
  if (documentsRes.error) {
    throw new Error(documentsRes.error.message)
  }

  const videoMap = new Map<string, LessonVideoDetails>(
    (videosRes.data ?? []).map((video) => [video.id, video]),
  )
  const docMap = new Map<string, DocumentSummary>(
    (documentsRes.data ?? []).map((doc) => [doc.id, doc]),
  )

  const videos: LessonVideoWithDetails[] = lessonVideoRows
    .map((lv) => ({
      ...lv,
      video: videoMap.get(lv.video_id) ?? null,
    }))
    .sort((a, b) => {
      if (a.role !== b.role) {
        return a.role === 'primary' ? -1 : 1
      }
      return (b.score ?? 0) - (a.score ?? 0)
    })

  const sources: LessonSourceWithDocument[] = lessonSourceRows.map((ls) => ({
    ...ls,
    document: docMap.get(ls.document_id) ?? null,
  }))

  return { videos, sources }
}

export function useLessonExtras(lessonId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: lessonKeys.extras(lessonId ?? ''),
    queryFn: () => fetchLessonExtras(lessonId ?? ''),
    enabled: Boolean(lessonId) && enabled && isSupabaseConfigured,
    staleTime: 60_000,
  })
}
